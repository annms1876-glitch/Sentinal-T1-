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

function redact(value) {
  return String(value ?? '').replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[REDACTED_AWS_KEY]').replace(/(secret|token|password|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]').slice(0, 500);
}

async function collectFiles(root) {
  const files = [];
  let totalBytes = 0;
  const stack = [{ directory: root, relative: '', depth: 0 }];
  while (stack.length) {
    const current = stack.pop();
    const entries = await readdir(current.directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const relative = path.join(current.relative, entry.name);
      const absolute = path.join(current.directory, entry.name);
      if (entry.isDirectory()) {
        if (current.depth < 8 && !ignoredDirectories.has(entry.name)) stack.push({ directory: absolute, relative, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(absolute);
      if (info.size > maxFileBytes) continue;
      totalBytes += info.size;
      if (totalBytes > maxTotalBytes) throw new Error(`Source exceeds the ${maxTotalBytes / 1024 / 1024} MiB secret-scan budget.`);
      files.push({ absolute, relative });
      if (files.length > maxFiles) throw new Error(`Source exceeds the ${maxFiles} file secret-scan budget.`);
    }
  }
  return files;
}

function runGitleaks(args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('gitleaks', args, { cwd, env, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; let bytes = 0; let timedOut = false; let overflow = false; let settled = false;
    const finish = (callback, value) => { if (!settled) { settled = true; clearTimeout(timer); callback(value); } };
    const stop = () => { if (process.platform !== 'win32' && child.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } } else child.kill('SIGKILL'); };
    const capture = (target, chunk) => { bytes += chunk.length; if (bytes > maxOutputBytes) { overflow = true; stop(); return; } if (target === 'stdout') stdout += chunk.toString('utf8'); else stderr += chunk.toString('utf8'); };
    child.stdout.on('data', (chunk) => capture('stdout', chunk)); child.stderr.on('data', (chunk) => capture('stderr', chunk));
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code, signal) => { if (timedOut) return finish(reject, new Error(`Gitleaks timed out after ${timeoutMs / 1000}s.`)); if (overflow) return finish(reject, new Error(`Gitleaks output exceeded ${maxOutputBytes} bytes.`)); finish(resolve, { code, signal, stdout, stderr }); });
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  });
}

export async function scanWithGitleaks(repositoryPath) {
  const root = path.resolve(repositoryPath);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Secret scan target must be a real directory, not a symbolic link.');
  const files = await collectFiles(root);
  if (!files.length) return { scanner: 'gitleaks', status: 'skipped', files_scanned: 0, findings: [], reason: 'No bounded files were found.' };
  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'sentinel-gitleaks-'));
  const sourceRoot = path.join(stagingRoot, 'source');
  const cacheRoot = path.join(stagingRoot, 'cache');
  const reportPath = path.join(stagingRoot, 'report.json');
  await mkdir(sourceRoot); await mkdir(cacheRoot);
  try {
    for (const file of files) { const staged = path.join(sourceRoot, file.relative); await mkdir(path.dirname(staged), { recursive: true }); await copyFile(file.absolute, staged); }
    const env = { PATH: process.env.PATH ?? '', HOME: cacheRoot, XDG_CACHE_HOME: cacheRoot, TMPDIR: cacheRoot, ...(process.platform === 'win32' ? { SYSTEMROOT: process.env.SYSTEMROOT ?? '' } : {}) };
    let result;
    try {
      result = await runGitleaks(['detect', '--source', sourceRoot, '--no-git', '--no-banner', '--redact', '--exit-code', '0', '--report-format', 'json', '--report-path', reportPath], sourceRoot, env);
    } catch (error) {
      if (error.code === 'ENOENT') return { scanner: 'gitleaks', status: 'skipped', files_scanned: files.length, findings: [], reason: 'Gitleaks is not installed or not available on PATH.' };
      throw error;
    }
    if (result.code !== 0) throw new Error(`Gitleaks exited with ${result.code ?? result.signal}: ${redact(result.stderr || result.stdout)}`);
    let report = [];
    try { report = JSON.parse(await (await import('node:fs/promises')).readFile(reportPath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw new Error('Gitleaks returned malformed JSON.'); }
    if (!Array.isArray(report)) throw new Error('Gitleaks returned an unexpected JSON format.');
    const findings = report.flatMap((item, index) => {
      const relative = path.relative(sourceRoot, path.resolve(sourceRoot, item.File ?? ''));
      if (relative.startsWith('..') || path.isAbsolute(relative)) return [];
      const original = files.find((file) => path.normalize(file.relative) === path.normalize(relative));
      if (!original) return [];
      const line = Number(item.StartLine) || 1;
      return [{ schema_version: '1.0.0', id: `gitleaks-${index + 1}`, status: 'static_only', finding_type: 'secret', severity: 'high', confidence: null, reproduction_status: 'not_attempted', verification_status: 'not_attempted', title: String(item.Description ?? item.RuleID ?? 'Potential secret exposure').slice(0, 240), location: { revision: 'working-tree (unpinned)', path: original.relative, start_line: line, ...(Number(item.EndLine) ? { end_line: Number(item.EndLine) } : {}) }, detection_method: { source: 'Gitleaks', ...(item.RuleID ? { rule_id: String(item.RuleID).slice(0, 200) } : {}), detail: 'Matched Gitleaks secret-detection rules in an isolated temporary copy; values were redacted and no code was executed.' }, evidence: [{ id: `gitleaks-evidence-${index + 1}`, type: 'scanner_finding', origin: 'gitleaks', summary: redact(item.Description ?? item.RuleID ?? 'Potential secret match'), redacted: true }], limitations: ['Secret candidate only; validity, ownership, rotation state, and exploitability were not verified.', 'No repository scripts, tests, builds, installs, or application commands were executed.'] }];
    });
    return { scanner: 'gitleaks', status: 'success', scanner_version: 'reported-by-gitleaks', files_scanned: files.length, findings };
  } finally { await rm(stagingRoot, { recursive: true, force: true }); }
}
