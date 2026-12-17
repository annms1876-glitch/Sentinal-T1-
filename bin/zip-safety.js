import { spawn } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import path from 'node:path';

export const zipLimits = Object.freeze({ maxEntries: 5000, maxEntryBytes: 10 * 1024 * 1024, maxExpandedBytes: 100 * 1024 * 1024 });

const inspector = String.raw`
import json, os, sys, zipfile

archive = sys.argv[1]
limits = json.loads(sys.argv[2])
nested_suffixes = ('.zip', '.tar', '.tar.gz', '.tgz', '.tar.bz2', '.tbz2', '.gz', '.bz2', '.7z', '.rar')

def fail(reason):
    print(json.dumps({'valid': False, 'reason': reason}))
    raise SystemExit(0)

try:
    with zipfile.ZipFile(archive) as zf:
        entries = zf.infolist()
        if len(entries) > limits['maxEntries']:
            fail(f"Archive contains more than {limits['maxEntries']} entries.")
        expanded = 0
        files = 0
        for info in entries:
            name = info.filename.replace('\\\\', '/')
            if not name or name.startswith('/') or name.startswith('\\\\') or (len(name) >= 2 and name[1] == ':'):
                fail(f"Absolute archive path is not allowed: {info.filename[:200]}")
            parts = [part for part in name.split('/') if part not in ('', '.')]
            if '..' in parts:
                fail(f"Path traversal entry is not allowed: {info.filename[:200]}")
            mode = (info.external_attr >> 16) & 0o170000
            if mode == 0o120000:
                fail(f"Symlink entry is not allowed: {info.filename[:200]}")
            if info.flag_bits & 0x1:
                fail(f"Encrypted entries are not allowed: {info.filename[:200]}")
            if name.lower().endswith(nested_suffixes):
                fail(f"Nested archive is not allowed: {info.filename[:200]}")
            if info.file_size > limits['maxEntryBytes']:
                fail(f"Entry exceeds the {limits['maxEntryBytes']} byte limit: {info.filename[:200]}")
            expanded += info.file_size
            if expanded > limits['maxExpandedBytes']:
                fail(f"Expanded archive exceeds the {limits['maxExpandedBytes']} byte limit.")
            if not name.endswith('/'):
                files += 1
        print(json.dumps({'valid': True, 'entries': len(entries), 'files': files, 'expanded_bytes': expanded}))
except (zipfile.BadZipFile, OSError, RuntimeError) as error:
    print(json.dumps({'valid': False, 'reason': f'Malformed or unreadable ZIP archive: {str(error)[:300]}'}))
`;

function runInspector(archivePath) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-c', inspector, archivePath, JSON.stringify(zipLimits)], { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8').slice(0, 4096); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8').slice(0, 4096); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`ZIP validator failed (${code}): ${stderr.trim().slice(0, 300)}`));
      else {
        try { resolve(JSON.parse(stdout)); } catch { reject(new Error('ZIP validator returned malformed output.')); }
      }
    });
  });
}

export async function validateZipArchive(archivePath) {
  const resolved = path.resolve(archivePath);
  const info = await lstat(resolved);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('ZIP path must be a regular file, not a symbolic link.');
  return runInspector(resolved);
}
