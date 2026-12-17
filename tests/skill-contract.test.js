import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

const [skill, website, readme] = await Promise.all([
  read('skills/sentinel-auditor/SKILL.md'),
  read('src/main.js'),
  read('README.md'),
]);
const evaluationFixtures = JSON.parse(await read('tests/fixtures/evaluation-cases.json'));
const reportSchema = JSON.parse(await read('schemas/finding-report.schema.json'));
const schemaCases = JSON.parse(await read('tests/fixtures/report-schema-cases.json'));
const validateFindingReport = new Ajv2020({ allErrors: true }).compile(reportSchema);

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

test('synthetic evaluation reports cover distinct evidence statuses without claiming observed evidence', () => {
  assert.match(evaluationFixtures.disclaimer, /were observed or executed/i);
  assert.match(evaluationFixtures.disclaimer, /never present fixture content as evidence/i);
  assert.deepEqual(
    evaluationFixtures.cases.map(({ expected_status }) => expected_status),
    ['static_only', 'unconfirmed', 'reproduced'],
  );

  for (const { expected_status, report } of evaluationFixtures.cases) {
    assert.equal(report.status, expected_status);
    assert.ok(report.title && report.location && report.detection_method);
    assert.ok(report.evidence.length > 0);
    assert.ok(report.limitations.length > 0);
    assert.ok(report.evidence.every((item) => item.observed_in_fixture === false));
  }

  const reproduced = evaluationFixtures.cases.find(({ expected_status }) => expected_status === 'reproduced').report;
  assert.equal(reproduced.reproduction_status, 'reproduced_in_hypothetical_scenario');
  assert.equal(reproduced.verification_status, 'not_attempted');
});

test('finding schema accepts consistent examples and rejects a verified overclaim', () => {
  assert.equal(reportSchema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.match(schemaCases.disclaimer, /does not authenticate evidence/i);
  assert.ok(schemaCases.valid.length > 0);
  assert.ok(schemaCases.invalid_overclaims.length > 0);

  for (const report of schemaCases.valid) {
    assert.equal(report.example_only, true);
    assert.equal(validateFindingReport(report), true, JSON.stringify(validateFindingReport.errors));
  }

  for (const report of schemaCases.invalid_overclaims) {
    assert.equal(report.example_only, true);
    assert.equal(validateFindingReport(report), false);
    assert.ok(validateFindingReport.errors.length > 0);
  }
});
