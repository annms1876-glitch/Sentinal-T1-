import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const maxGitOutputBytes = 1024 * 1024;

function runGit(args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let bytes = 0;
    const capture = (target, chunk) => {
      bytes += chunk.length;
      if (bytes > maxGitOutputBytes) {
        child.kill('SIGKILL');
        reject(new Error('Git output exceeded the configured limit.'));
        return;
      }
      if (target === 'stdout') stdout += chunk.toString('utf8');
      else stderr += chunk.toString('utf8');
    };
    child.stdout.on('data', (chunk) => capture('stdout', chunk));
    child.stderr.on('data', (chunk) => capture('stderr', chunk));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code !== 0) reject(new Error(`git ${args[0]} failed (${code ?? signal}): ${stderr.trim().slice(0, 500)}`));
      else resolve(stdout.trim());
    });
  });
}

function extractGitArchive(revision, repositoryPath, destination) {
  return new Promise((resolve, reject) => {
    const git = spawn('git', ['archive', '--format=tar', revision], { cwd: repositoryPath, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    const tar = spawn('tar', ['-xf', '-', '-C', destination], { shell: false, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    tar.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8').slice(0, 500); });
    git.on('error', reject);
    tar.on('error', reject);
    git.stdout.pipe(tar.stdin);
    git.on('close', (gitCode) => {
      if (gitCode !== 0) tar.kill('SIGKILL');
    });
    tar.on('close', (tarCode) => {
      if (tarCode !== 0) reject(new Error(`Git snapshot extraction failed: ${stderr.trim() || `tar exited with ${tarCode}`}`));
      else resolve();
    });
  });
}

export async function createGitSnapshot(repositoryPath) {
  const root = path.resolve(repositoryPath);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Audit target must be a real Git directory, not a symbolic link.');
  const revision = await runGit(['rev-parse', '--verify', 'HEAD^{commit}'], root);
  const snapshotRoot = await mkdtemp(path.join(os.tmpdir(), 'sentinel-snapshot-'));
  try {
    await extractGitArchive(revision, root, snapshotRoot);
    return { root, revision, snapshotRoot };
  } catch (error) {
    await rm(snapshotRoot, { recursive: true, force: true });
    throw error;
  }
}

export { runGit };

export function sha256(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
}

export async function persistAudit(root, audit) {
  const directory = path.join(root, '.sentinel', 'audits');
  await mkdir(directory, { recursive: true });
  const auditId = `audit-${Date.now()}-${sha256(audit).slice(0, 12)}`;
  const record = { ...audit, audit_id: auditId, persisted_at: new Date().toISOString() };
  const output = path.join(directory, `${auditId}.json`);
  const temporary = path.join(directory, `.${auditId}.${process.pid}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await rename(temporary, output);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return { auditId, output, record };
}
