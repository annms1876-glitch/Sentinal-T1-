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

function run(command, args, cwd, cacheDir) {
  return new Promise((resolve, reject) => {
    const env = { PATH: process.env.PATH ?? '', HOME: cacheDir, XDG_CACHE_HOME: cacheDir, TMPDIR: cacheDir, PYTHONNOUSERSITE: '1', ...(process.platform === 'win32' ? { SYSTEMROOT: process.env.SYSTEMROOT ?? '' } : {}) };
    const child = spawn(command, args, { cwd, env, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let bytes = 0;
    let overflow = false;
    let timedOut = false;
    let settled = false;
    const finish = (callback, value) => {
      if (!settled) { settled = true; clearTimeout(timer); callback(value); }
    };
    const stop = () => {
      if (process.platform !== 'win32' && child.pid) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      } else child.kill('SIGKILL');
    };
    const capture = (target, chunk) => {
      bytes += chunk.length;
      if (bytes > maxOutputBytes) { overflow = true; stop(); return; }
      if (target === 'stdout') stdout += chunk.toString('utf8');
      else stderr += chunk.toString('utf8');
    };
    child.stdout.on('data', (chunk) => capture('stdout', chunk));
    child.stderr.on('data', (chunk) => capture('stderr', chunk));
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code, signal) => {
      if (timedOut) return finish(reject, new Error(`Ruff timed out after ${timeoutMs / 1000}s.`));
      if (overflow) return finish(reject, new Error(`Ruff output exceeded ${maxOutputBytes} bytes.`));
      finish(resolve, { code, signal, stdout, stderr });
    });
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  });
}

async function collectPythonFiles(root) {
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
      if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.py') continue;
      const info = await stat(absolute);
      if (info.size > maxFileBytes) continue;
      totalBytes += info.size;
      if (totalBytes > maxTotalBytes) throw new Error(`Python source exceeds the ${maxTotalBytes / 1024 / 1024} MiB scan budget.`);
      files.push({ absolute, relative });
      if (files.length > maxFiles) throw new Error(`Python source exceeds the ${maxFiles} file scan budget.`);
    }
  }
  return files;
}

export async function scanWithRuff(repositoryPath) {
  const root = path.resolve(repositoryPath);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Scan target must be a real directory, not a symbolic link.');
  const files = await collectPythonFiles(root);
  if (!files.length) return { scanner: 'ruff', status: 'skipped', files_scanned: 0, findings: [], reason: 'No supported Python files were found.' };

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'sentinel-ruff-'));
  const sourceRoot = path.join(stagingRoot, 'source');
  const cacheRoot = path.join(stagingRoot, 'cache');
  await mkdir(sourceRoot);
  await mkdir(cacheRoot);
  try {
    for (const file of files) {
      const staged = path.join(sourceRoot, file.relative);
      await mkdir(path.dirname(staged), { recursive: true });
      await copyFile(file.absolute, staged);
    }
    let versionResult;
    try {
      versionResult = await run('ruff', ['--version'], sourceRoot, cacheRoot);
    } catch (error) {
      if (error.code === 'ENOENT') return { scanner: 'ruff', status: 'skipped', files_scanned: files.length, findings: [], reason: 'Ruff is not installed or not available on PATH.' };
      throw error;
    }
    if (versionResult.code !== 0) throw new Error(`Ruff version check failed: ${versionResult.stderr.slice(0, 500)}`);
    const scan = await run('ruff', ['check', '--isolated', '--no-cache', '--output-format', 'json', ...files.map((file) => path.join(sourceRoot, file.relative))], sourceRoot, cacheRoot);
    if (scan.code !== 0 && scan.code !== 1) throw new Error(`Ruff exited with ${scan.code ?? scan.signal}: ${scan.stderr.slice(0, 500)}`);
    let parsed;
    try { parsed = JSON.parse(scan.stdout); } catch { throw new Error('Ruff returned malformed JSON.'); }
    if (!Array.isArray(parsed)) throw new Error('Ruff returned an unexpected JSON format.');

    const findings = parsed.flatMap((item, index) => {
      const stagedPath = path.resolve(sourceRoot, item.filename ?? '');
      const relative = path.relative(sourceRoot, stagedPath);
      if (relative.startsWith('..') || path.isAbsolute(relative)) return [];
      const original = files.find((file) => path.normalize(file.relative) === path.normalize(relative));
      if (!original) return [];
      const row = Number(item.location?.row) || 1;
      return [{
        schema_version: '1.0.0', id: `ruff-${index + 1}`, status: 'static_only', finding_type: 'code_quality',
        severity: 'medium', confidence: null, reproduction_status: 'not_attempted', verification_status: 'not_attempted',
        title: String(item.message ?? item.code ?? 'Static lint candidate').slice(0, 240),
        location: { revision: 'working-tree (unpinned)', path: original.relative, start_line: row, ...(Number(item.end_location?.row) ? { end_line: Number(item.end_location.row) } : {}) },
        detection_method: { source: 'Ruff', ...(item.code ? { rule_id: String(item.code).slice(0, 200) } : {}), detail: 'Matched Ruff default Python lint rules in isolated mode; no code was executed.' },
        evidence: [{ id: `ruff-evidence-${index + 1}`, type: 'scanner_finding', origin: 'ruff', summary: String(item.message ?? item.code ?? 'Static lint match').slice(0, 500) }],
        limitations: ['Static lint result only; runtime behavior and impact were not verified.', 'No repository tests, builds, installs, or application commands were executed.'],
      }];
    });
    return { scanner: 'ruff', status: 'success', scanner_version: versionResult.stdout.trim().slice(0, 80), files_scanned: files.length, findings };
  } finally {
    await rm(stagingRoot, { recursive: true, force: true });
  }
}
