import { spawn } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ignoredDirectories = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.venv', 'venv']);
const maxFiles = 1000;
const maxFileBytes = 1024 * 1024;
const maxTotalBytes = 25 * 1024 * 1024;
const maxOutputBytes = 4 * 1024 * 1024;
const timeoutMs = 120_000;

async function collectFiles(root) {
  const files = []; let totalBytes = 0; const stack = [{ directory: root, relative: '', depth: 0 }];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of await readdir(current.directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const relative = path.join(current.relative, entry.name); const absolute = path.join(current.directory, entry.name);
      if (entry.isDirectory()) { if (current.depth < 8 && !ignoredDirectories.has(entry.name)) stack.push({ directory: absolute, relative, depth: current.depth + 1 }); continue; }
      if (!entry.isFile()) continue;
      const info = await stat(absolute); if (info.size > maxFileBytes) continue;
      totalBytes += info.size; if (totalBytes > maxTotalBytes) throw new Error('Source exceeds the 25 MiB Trivy scan budget.');
      files.push({ absolute, relative }); if (files.length > maxFiles) throw new Error(`Source exceeds the ${maxFiles} file Trivy scan budget.`);
    }
  }
  return files;
}

function runTrivy(args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('trivy', args, { cwd, env, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; let bytes = 0; let timedOut = false; let overflow = false; let settled = false;
    const finish = (callback, value) => { if (!settled) { settled = true; clearTimeout(timer); callback(value); } };
    const stop = () => { if (process.platform !== 'win32' && child.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } } else child.kill('SIGKILL'); };
    const capture = (target, chunk) => { bytes += chunk.length; if (bytes > maxOutputBytes) { overflow = true; stop(); return; } if (target === 'stdout') stdout += chunk.toString('utf8'); else stderr += chunk.toString('utf8'); };
    child.stdout.on('data', (chunk) => capture('stdout', chunk)); child.stderr.on('data', (chunk) => capture('stderr', chunk)); child.on('error', (error) => finish(reject, error));
    child.on('close', (code, signal) => { if (timedOut) return finish(reject, new Error(`Trivy timed out after ${timeoutMs / 1000}s.`)); if (overflow) return finish(reject, new Error(`Trivy output exceeded ${maxOutputBytes} bytes.`)); finish(resolve, { code, signal, stdout, stderr }); });
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  });
}

function normalize(report) {
  return (report.Results ?? []).flatMap((result, resultIndex) => {
    const pathName = result.Target ?? 'filesystem';
    const vulnerabilities = (result.Vulnerabilities ?? []).map((item) => ({ type: 'dependency', title: item.Title ?? item.VulnerabilityID ?? 'Filesystem vulnerability', rule: item.VulnerabilityID, severity: item.Severity ?? 'UNKNOWN', summary: item.Description ?? item.Title ?? item.VulnerabilityID }));
    const misconfigs = (result.Misconfigurations ?? []).map((item) => ({ type: 'configuration', title: item.Title ?? item.ID ?? 'Configuration issue', rule: item.ID, severity: item.Severity ?? 'UNKNOWN', summary: item.Message ?? item.Title ?? item.ID }));
    const secrets = (result.Secrets ?? []).map((item) => ({ type: 'secret', title: item.Title ?? item.RuleID ?? 'Potential secret', rule: item.RuleID, severity: item.Severity ?? 'HIGH', summary: 'Potential secret detected; value redacted.' }));
    return [...vulnerabilities, ...misconfigs, ...secrets].map((item, index) => ({ schema_version: '1.0.0', id: `trivy-${resultIndex + 1}-${index + 1}`, status: 'static_only', finding_type: item.type, severity: String(item.severity).toLowerCase() === 'unknown' ? 'unknown' : String(item.severity).toLowerCase(), confidence: null, reproduction_status: 'not_attempted', verification_status: 'not_attempted', title: String(item.title).slice(0, 240), location: { revision: 'working-tree (unpinned)', path: pathName }, detection_method: { source: 'Trivy', ...(item.rule ? { rule_id: String(item.rule).slice(0, 200) } : {}), detail: 'Matched Trivy filesystem analysis in an isolated temporary copy; no repository code was executed.' }, evidence: [{ id: `trivy-evidence-${resultIndex + 1}-${index + 1}`, type: item.type === 'dependency' ? 'dependency_advisory' : 'scanner_finding', origin: 'trivy', summary: String(item.summary).slice(0, 500), ...(item.type === 'secret' ? { redacted: true } : {}) }], limitations: ['Static filesystem result only; reachability, exploitability, and runtime impact were not verified.', 'No repository scripts, tests, builds, installs, or application commands were executed.'] }));
  });
}

export async function scanWithTrivy(repositoryPath) {
  const root = path.resolve(repositoryPath); const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Trivy scan target must be a real directory, not a symbolic link.');
  const files = await collectFiles(root); if (!files.length) return { scanner: 'trivy', status: 'skipped', files_scanned: 0, findings: [], reason: 'No bounded files were found.' };
  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'sentinel-trivy-')); const sourceRoot = path.join(stagingRoot, 'source'); const cacheRoot = path.join(stagingRoot, 'cache'); await mkdir(sourceRoot); await mkdir(cacheRoot);
  try {
    for (const file of files) { const staged = path.join(sourceRoot, file.relative); await mkdir(path.dirname(staged), { recursive: true }); await copyFile(file.absolute, staged); }
    const env = { PATH: process.env.PATH ?? '', HOME: cacheRoot, XDG_CACHE_HOME: cacheRoot, TMPDIR: cacheRoot, ...(process.platform === 'win32' ? { SYSTEMROOT: process.env.SYSTEMROOT ?? '' } : {}) };
    let result; try { result = await runTrivy(['fs', '--format', 'json', '--exit-code', '0', '--no-progress', '--scanners', 'vuln,misconfig,secret', sourceRoot], sourceRoot, env); } catch (error) { if (error.code === 'ENOENT') return { scanner: 'trivy', status: 'skipped', files_scanned: files.length, findings: [], reason: 'Trivy is not installed or not available on PATH.' }; throw error; }
    if (result.code !== 0) throw new Error(`Trivy exited with ${result.code ?? result.signal}: ${result.stderr.slice(0, 500)}`);
    let report; try { report = JSON.parse(result.stdout); } catch { throw new Error('Trivy returned malformed JSON.'); }
    return { scanner: 'trivy', status: 'success', scanner_version: 'reported-by-trivy', files_scanned: files.length, findings: normalize(report) };
  } finally { await rm(stagingRoot, { recursive: true, force: true }); }
}
