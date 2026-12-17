import assert from 'node:assert/strict';
import test from 'node:test';
import { validateGitUrl } from '../bin/git-url-safety.js';

test('Git URL validator accepts HTTPS and SSH with public DNS results', async () => {
  const lookup = async (host) => [{ address: host === 'git.example.test' ? '203.0.113.10' : '2001:db8::10' }];
  const https = await validateGitUrl('https://git.example.test/team/repo.git', lookup);
  assert.deepEqual(https, { protocol: 'https', hostname: 'git.example.test', port: 443, pathname: '/team/repo.git', addresses: ['203.0.113.10'] });
  const ssh = await validateGitUrl('ssh://git.example.test/team/repo.git', lookup);
  assert.equal(ssh.port, 22);
});

test('Git URL validator rejects unsafe schemes, credentials, ports, and traversal', async () => {
  const lookup = async () => [{ address: '203.0.113.10' }];
  for (const value of ['file:///etc/passwd', 'http://git.example.test/a.git', 'https://user:pass@git.example.test/a.git', 'https://git.example.test:8443/a.git', 'https://git.example.test/../a.git']) {
    await assert.rejects(validateGitUrl(value, lookup));
  }
});

test('Git URL validator rejects private, loopback, link-local, multicast, and reserved DNS results', async () => {
  for (const address of ['127.0.0.1', '10.0.0.8', '172.16.0.2', '192.168.1.2', '169.254.169.254', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', 'ff02::1']) {
    await assert.rejects(validateGitUrl('https://git.example.test/team/repo.git', async () => [{ address }]));
  }
});
