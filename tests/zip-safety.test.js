import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const cliPath = fileURLToPath(new URL('../bin/sentinel-auditor.js', import.meta.url));

function makeZip(output, mode) {
  const script = `import sys, zipfile\nout=sys.argv[1]\nmode=sys.argv[2]\nwith zipfile.ZipFile(out, 'w') as z:\n    if mode == 'safe': z.writestr('src/main.js', 'console.log(1)')\n    elif mode == 'traversal': z.writestr('../escape.txt', 'x')\n    elif mode == 'absolute': z.writestr('/etc/passwd', 'x')\n    elif mode == 'nested': z.writestr('bundle.zip', 'not a nested archive')\n    elif mode == 'encrypted': z.writestr('secret.txt', 'x')\n    elif mode == 'symlink':\n        info=zipfile.ZipInfo('link'); info.external_attr=(0o120777 << 16) | 0xA000; z.writestr(info, 'target')\n    elif mode == 'large': z.writestr('large.bin', 'x' * 10485761)\nif mode == 'encrypted':\n    data=bytearray(open(out, 'rb').read())\n    for signature, offset in [(b'PK\\x03\\x04', 6), (b'PK\\x01\\x02', 8)]:\n        pos=0\n        while True:\n            pos=data.find(signature, pos)\n            if pos < 0: break\n            data[pos+offset] |= 1; pos += 4\n    open(out, 'wb').write(data)\n`;
  const result = spawnSync('python3', ['-c', script, output, mode], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

test('validate-zip accepts a bounded ordinary archive', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sentinel-zip-'));
  try {
    const archive = path.join(dir, 'safe.zip'); makeZip(archive, 'safe');
    const result = spawnSync(process.execPath, [cliPath, 'validate-zip', archive, '--json'], { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { valid: true, entries: 1, files: 1, expanded_bytes: 14 });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('validate-zip rejects traversal, absolute, nested, encrypted, symlink, and oversized entries', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sentinel-zip-malicious-'));
  try {
    for (const mode of ['traversal', 'absolute', 'nested', 'encrypted', 'symlink', 'large']) {
      const archive = path.join(dir, `${mode}.zip`); makeZip(archive, mode);
      const result = spawnSync(process.execPath, [cliPath, 'validate-zip', archive, '--json'], { cwd: root, encoding: 'utf8' });
      assert.equal(result.status, 1, `${mode}: ${result.stderr}`);
      const parsed = JSON.parse(result.stdout);
      assert.equal(parsed.valid, false, `${mode}: ${result.stdout}`);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('validate-zip rejects malformed archives and symlink paths', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sentinel-zip-invalid-'));
  try {
    const malformed = path.join(dir, 'malformed.zip'); await writeFile(malformed, 'not a zip');
    const invalid = spawnSync(process.execPath, [cliPath, 'validate-zip', malformed, '--json'], { cwd: root, encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.equal(JSON.parse(invalid.stdout).valid, false);
    const link = path.join(dir, 'link.zip');
    const linkResult = spawnSync('ln', ['-s', malformed, link]); assert.equal(linkResult.status, 0);
    const rejectedLink = spawnSync(process.execPath, [cliPath, 'validate-zip', link], { cwd: root, encoding: 'utf8' });
    assert.equal(rejectedLink.status, 2);
    assert.match(rejectedLink.stderr, /symbolic link/i);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
