import { spawn } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readdir, rm, stat, copyFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ignoredDirectories = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.venv', 'venv']);
const dependencyFiles = new Set(['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'requirements.txt', 'poetry.lock', 'Pipfile.lock', 'go.mod', 'go.sum', 'Gemfile.lock', 'Cargo.lock', 'composer.lock', 'pom.xml', 'gradle.lockfile']);
const maxFiles = 500;
const maxFileBytes = 2 * 1024 * 1024;
const maxTotalBytes = 25 * 1024 * 1024;
const maxOutputBytes = 4 * 1024 * 1024;
const timeoutMs = 120_000;

async function collectDependencyFiles(root) {
  const files = []; let totalBytes = 0; const stack = [{ directory: root, relative: '', depth: 0 }];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of await readdir(current.directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const relative = path.join(current.relative, entry.name); const absolute = path.join(current.directory, entry.name);
      if (entry.isDirectory()) { if (current.depth < 8 && !ignoredDirectories.has(entry.name)) stack.push({ directory: absolute, relative, depth: current.depth + 1 }); continue; }
      if (!entry.isFile() || !dependencyFiles.has(entry.name)) continue;
      const info = await stat(absolute); if (info.size > maxFileBytes) continue;
      totalBytes += info.size; if (totalBytes > maxTotalBytes) throw new Error('Dependency manifests exceed the 25 MiB OSV scan budget.');
      files.push({ absolute, relative }); if (files.length > maxFiles) throw new Error(`Dependency manifests exceed the ${maxFiles} file scan budget.`);
    }
  }
  return files;
}

function runOsv(args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('osv-scanner', args, { cwd, env, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; let bytes = 0; let timedOut = false; let overflow = false; let settled = false;
    const finish = (callback, value) => { if (!settled) { settled = true; clearTimeout(timer); callback(value); } };
    const stop = () => { if (process.platform !== 'win32' && child.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } } else child.kill('SIGKILL'); };
    const capture = (target, chunk) => { bytes += chunk.length; if (bytes > maxOutputBytes) { overflow = true; stop(); return; } if (target === 'stdout') stdout += chunk.toString('utf8'); else stderr += chunk.toString('utf8'); };
    child.stdout.on('data', (chunk) => capture('stdout', chunk)); child.stderr.on('data', (chunk) => capture('stderr', chunk)); child.on('error', (error) => finish(reject, error));
    child.on('close', (code, signal) => { if (timedOut) return finish(reject, new Error(`OSV-Scanner timed out after ${timeoutMs / 1000}s.`)); if (overflow) return finish(reject, new Error(`OSV-Scanner output exceeded ${maxOutputBytes} bytes.`)); finish(resolve, { code, signal, stdout, stderr }); });
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  });
}

function normalize(report, files) {
  const results = Array.isArray(report?.results) ? report.results : [];
  return results.flatMap((result, resultIndex) => {
    const source = result.source?.path ?? result.source?.file ?? result.packageSource?.path ?? '';
    const relative = path.normalize(source);
    const file = files.find((item) => path.normalize(item.relative) === relative || path.basename(item.relative) === path.basename(relative));
    const vulnerabilities = [...(result.vulnerabilities ?? []), ...(result.packages ?? []).flatMap((pkg) => (pkg.vulnerabilities ?? []).map((vulnerability) => ({ ...vulnerability, package: pkg.package ?? pkg })))];
    return vulnerabilities.map((vulnerability, index) => ({ schema_version: '1.0.0', id: `osv-${resultIndex + 1}-${index + 1}`, status: 'static_only', finding_type: 'dependency', severity: 'high', confidence: null, reproduction_status: 'not_attempted', verification_status: 'not_attempted', title: String(vulnerability.summary ?? vulnerability.id ?? 'Dependency vulnerability').slice(0, 240), location: { revision: 'working-tree (unpinned)', path: file?.relative ?? relative ?? 'dependency manifest', ...(Number(vulnerability.database_specific?.start_line) ? { start_line: Number(vulnerability.database_specific.start_line) } : {}) }, detection_method: { source: 'OSV-Scanner', ...(vulnerability.id ? { rule_id: String(vulnerability.id).slice(0, 200) } : {}), detail: 'Matched an OSV advisory against a dependency manifest; no repository code was executed.' }, evidence: [{ id: `osv-evidence-${resultIndex + 1}-${index + 1}`, type: 'dependency_advisory', origin: 'osv-scanner', summary: String(vulnerability.summary ?? vulnerability.id ?? 'OSV advisory').slice(0, 500) }], limitations: ['Dependency advisory match only; reachability, exploitability, and runtime exposure were not verified.', 'No repository scripts, tests, builds, installs, or application commands were executed.'] }));
  });
}

export async function scanWithOsv(repositoryPath) {
  const root = path.resolve(repositoryPath); const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('OSV scan target must be a real directory, not a symbolic link.');
  const files = await collectDependencyFiles(root); if (!files.length) return { scanner: 'osv-scanner', status: 'skipped', files_scanned: 0, findings: [], reason: 'No supported dependency manifests were found.' };
  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'sentinel-osv-')); const sourceRoot = path.join(stagingRoot, 'source'); const cacheRoot = path.join(stagingRoot, 'cache'); await mkdir(sourceRoot); await mkdir(cacheRoot);
  try {
    for (const file of files) { const staged = path.join(sourceRoot, file.relative); await mkdir(path.dirname(staged), { recursive: true }); await copyFile(file.absolute, staged); }
    let result; const env = { PATH: process.env.PATH ?? '', HOME: cacheRoot, XDG_CACHE_HOME: cacheRoot, TMPDIR: cacheRoot, ...(process.platform === 'win32' ? { SYSTEMROOT: process.env.SYSTEMROOT ?? '' } : {}) };
    try { result = await runOsv(['scan', 'source', '--recursive', '--format', 'json', '--verbosity', 'error', sourceRoot], sourceRoot, env); } catch (error) { if (error.code === 'ENOENT') return { scanner: 'osv-scanner', status: 'skipped', files_scanned: files.length, findings: [], reason: 'OSV-Scanner is not installed or not available on PATH.' }; throw error; }
    if (result.code !== 0) throw new Error(`OSV-Scanner exited with ${result.code ?? result.signal}: ${result.stderr.slice(0, 500)}`);
    let report; try { report = JSON.parse(result.stdout); } catch { throw new Error('OSV-Scanner returned malformed JSON.'); }
    return { scanner: 'osv-scanner', status: 'success', scanner_version: report.osvScannerVersion ?? 'reported-by-osv-scanner', files_scanned: files.length, findings: normalize(report, files) };
  } finally { await rm(stagingRoot, { recursive: true, force: true }); }
}
