import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

const [skill, website, readme] = await Promise.all([
  read('skills/sentinel-auditor/SKILL.md'),
  read('src/main.js'),
  read('README.md'),
]);

test('skill metadata and evidence states are present', () => {
  assert.match(skill, /^name: sentinel-auditor$/m);
  for (const state of ['static_only', 'unconfirmed', 'reproduced', 'patch_proposed', 'verified']) {
    assert.ok(skill.includes(state), `missing state: ${state}`);
  }
});

test('skill preserves repository safety boundaries', () => {
  assert.match(skill, /untrusted data/i);
  assert.match(skill, /permitted disposable sandbox/i);
  assert.match(skill, /Do not edit, commit, push/i);
  assert.match(skill, /Never reveal secrets/i);
});

test('website and README use the repository-local skill path, not an unpublished installer', () => {
  assert.ok(website.includes('data-copy="skills/sentinel-auditor/"'));
  assert.match(website, /copy the skill folder from this repository/i);
  assert.match(website, /This website explains the skill; it does not run audits/i);
  assert.ok(readme.includes('skills/sentinel-auditor'));
  assert.doesNotMatch(website, /npx skills add sentinel-auditor/);
});
