import { spawn } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rulesPath = fileURLToPath(new URL('../rules/sentinel-security.yml', import.meta.url));
const ignoredDirectories = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.venv', 'venv']);
const sourceExtensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.py']);
const maxFiles = 1000;
const maxFileBytes = 1024 * 1024;
const maxTotalBytes = 25 * 1024 * 1024;
const maxOutputBytes = 4 * 1024 * 1024;
const timeoutMs = 120_000;

function redact(text) {
  return text
    .replace(/(\b(?:password|passwd|token|secret|api[_-]?key|authorization)\b\s*[:=]\s*)["']?[^\s"',;]+/gi, '$1[REDACTED]')
    .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[REDACTED_AWS_KEY]')
    .slice(0, 500);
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
      if (!entry.isFile() || !sourceExtensions.has(path.extname(entry.name).toLowerCase())) continue;
      const info = await stat(absolute);
      if (info.size > maxFileBytes) continue;
      totalBytes += info.size;
      if (totalBytes > maxTotalBytes) throw new Error(`Source exceeds the ${maxTotalBytes / 1024 / 1024} MiB scan budget.`);
      files.push({ absolute, relative });
      if (files.length > maxFiles) throw new Error(`Source exceeds the ${maxFiles} file scan budget.`);
    }
  }
  return files;
}

function runSemgrep(args, cwd, cacheDir) {
  return new Promise((resolve, reject) => {
    const env = {
      PATH: process.env.PATH ?? '',
      HOME: cacheDir,
      XDG_CACHE_HOME: cacheDir,
      TMPDIR: cacheDir,
      SEMGREP_SEND_METRICS: 'off',
      ...(process.platform === 'win32' ? { SYSTEMROOT: process.env.SYSTEMROOT ?? '' } : {}),
    };
    const child = spawn('semgrep', args, { cwd, env, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let settled = false;
    let timedOut = false;
    let overOutput = false;
    const finish = (callback, value) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        callback(value);
      }
    };
    const stop = () => {
      if (process.platform !== 'win32' && child.pid) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      } else child.kill('SIGKILL');
    };
    const onData = (which, chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > maxOutputBytes) {
        overOutput = true;
        stop();
        return;
      }
      if (which === 'stdout') stdout += chunk.toString('utf8');
      else stderr += chunk.toString('utf8');
    };
    child.stdout.on('data', (chunk) => onData('stdout', chunk));
    child.stderr.on('data', (chunk) => onData('stderr', chunk));
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code, signal) => {
      if (timedOut) return finish(reject, new Error(`Semgrep timed out after ${timeoutMs / 1000}s.`));
      if (overOutput) return finish(reject, new Error(`Semgrep output exceeded ${maxOutputBytes} bytes.`));
      finish(resolve, { code, signal, stdout, stderr });
    });
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeoutMs);
  });
}

export async function scanWithSemgrep(repositoryPath) {
  const root = path.resolve(repositoryPath);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Scan target must be a real directory, not a symbolic link.');

  const files = await collectFiles(root);
  if (!files.length) {
    return {
      kind: 'static_security_scan', status: 'skipped', scanner: 'semgrep', files_scanned: 0, findings: [],
      limitations: ['No supported Python/JavaScript/TypeScript files were found.', 'No repository commands were executed.'],
    };
  }

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'sentinel-scan-'));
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

    const args = [
      'scan', '--config', rulesPath, '--json', '--metrics=off', '--disable-version-check', '--no-git-ignore',
      ...files.map((file) => path.join(sourceRoot, file.relative)),
    ];
    let result;
    try {
      result = await runSemgrep(args, sourceRoot, cacheRoot);
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('Semgrep is not installed or not available on PATH. Install Semgrep separately; Sentinel will not install or download tools automatically.');
      throw error;
    }
    if (result.code !== 0) throw new Error(`Semgrep exited with ${result.code ?? result.signal}: ${redact(result.stderr || result.stdout)}`);

    let parsed;
    try { parsed = JSON.parse(result.stdout); } catch { throw new Error('Semgrep returned malformed JSON.'); }
    if (!Array.isArray(parsed.results) || (parsed.errors?.length ?? 0) > 0) throw new Error(`Semgrep reported an incomplete scan: ${redact(JSON.stringify(parsed.errors ?? []))}`);

    const findings = parsed.results.map((item, index) => {
      const stagedPath = path.isAbsolute(item.path) ? path.resolve(item.path) : path.resolve(sourceRoot, item.path);
      const relative = path.relative(sourceRoot, stagedPath);
      if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
      const originalFile = files.find((file) => path.normalize(file.relative) === path.normalize(relative));
      if (!originalFile) return null;
      const line = Number(item.start?.line) || 1;
      return {
        schema_version: '1.0.0',
        id: `semgrep-${index + 1}`,
        status: 'static_only',
        finding_type: 'security',
        severity: ({ ERROR: 'high', WARNING: 'medium', INFO: 'info' })[item.extra?.severity] ?? 'unknown',
        confidence: null,
        reproduction_status: 'not_attempted',
        verification_status: 'not_attempted',
        title: String(item.extra?.message ?? item.check_id ?? 'Static security candidate').slice(0, 240),
        location: { revision: 'working-tree (unpinned)', path: originalFile.relative, start_line: line, ...(Number(item.end?.line) ? { end_line: Number(item.end.line) } : {}) },
        detection_method: { source: 'Semgrep', ...(item.check_id ? { rule_id: String(item.check_id).slice(0, 200) } : {}), detail: 'Matched Sentinel-owned local static-analysis rules; no code was executed.' },
        evidence: [{ id: `semgrep-evidence-${index + 1}`, type: 'scanner_finding', origin: 'semgrep', summary: redact(item.extra?.lines ?? item.check_id ?? 'Static rule match') }],
        limitations: ['Static pattern match only; exploitability and reachability were not verified.', 'No repository tests, builds, installs, or application commands were executed.'],
      };
    }).filter(Boolean);

    return {
      kind: 'static_security_scan',
      status: 'success',
      scanner: 'semgrep',
      scanner_version: parsed.version ?? 'unknown',
      ruleset: 'Sentinel local rules v1',
      target: path.resolve(root),
      files_scanned: files.length,
      findings,
      limitations: ['Only Sentinel-owned Semgrep rules and supported source files were scanned.', 'Untrusted repository Semgrep configuration and rules were not used.', 'Findings are static-only; no runtime reproduction or patch verification was attempted.'],
    };
  } finally {
    await rm(stagingRoot, { recursive: true, force: true });
  }
}
