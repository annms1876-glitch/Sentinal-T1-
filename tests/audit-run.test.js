import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const cliPath = fileURLToPath(new URL('../bin/sentinel-auditor.js', import.meta.url));

function git(repo, args) {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('audit run pins the committed revision and persists evidence across process boundaries', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'sentinel-audit-run-'));
  try {
    const repo = path.join(tempDir, 'repo');
    const bin = path.join(tempDir, 'bin');
    await (await import('node:fs/promises')).mkdir(repo, { recursive: true });
    await (await import('node:fs/promises')).mkdir(bin);
    await writeFile(path.join(repo, 'example.js'), 'eval(userInput);\n');
    await writeFile(path.join(bin, 'semgrep'), `#!${process.execPath}\nconsole.log(JSON.stringify({version:'mock-semgrep',errors:[],results:[{path:process.argv.at(-1),start:{line:1},end:{line:1},check_id:'sentinel.javascript.dynamic-eval',extra:{severity:'ERROR',message:'Dynamic evaluation',lines:'eval(userInput);'}}]}));\n`);
    await chmod(path.join(bin, 'semgrep'), 0o755);
    git(repo, ['init', '-q']);
    git(repo, ['config', 'user.email', 'test@example.invalid']);
    git(repo, ['config', 'user.name', 'Sentinel Test']);
    git(repo, ['add', '.']);
    git(repo, ['commit', '-qm', 'fixture']);
    const revision = git(repo, ['rev-parse', 'HEAD']);

    const result = spawnSync(process.execPath, [cliPath, 'audit', 'run', repo, '--json'], {
      cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` }, timeout: 10000,
    });
    assert.equal(result.status, 1, result.stderr);
    const audit = JSON.parse(result.stdout);
    assert.equal(audit.kind, 'sentinel_audit');
    assert.equal(audit.revision.sha, revision);
    assert.equal(audit.revision.immutable, true);
    assert.equal(audit.execution.source_scripts_executed, false);
    assert.equal(audit.findings.length, 1);
    assert.equal(audit.findings[0].location.revision, revision);
    assert.match(audit.findings[0].fingerprint, /^[a-f0-9]{64}$/);
    assert.match(audit.findings[0].evidence[0].sha256, /^[a-f0-9]{64}$/);

    const persisted = JSON.parse(await readFile(audit.storage_path, 'utf8'));
    assert.equal(persisted.audit_id, audit.audit_id);
    assert.equal(persisted.revision.sha, revision);
    assert.equal(persisted.findings[0].id, audit.findings[0].id);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
