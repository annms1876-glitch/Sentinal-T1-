import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const repoPath = fileURLToPath(root);
const cliPath = fileURLToPath(new URL('../bin/sentinel-auditor.js', import.meta.url));

const [skill, claudeSkill, website, readme] = await Promise.all([
  read('skills/sentinel-auditor/SKILL.md'),
  read('.claude/skills/sentinel-auditor/SKILL.md'),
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
  assert.equal(claudeSkill, skill);
  assert.match(skill, /untrusted data/i);
  assert.match(skill, /permitted disposable sandbox/i);
  assert.match(skill, /Do not edit, commit, push/i);
  assert.match(skill, /Never reveal secrets/i);
  assert.match(skill, /Semgrep and Ruff when installed separately/i);
  assert.match(skill, /does not execute repository code/i);
});

test('website and README use the repository-local skill path, not an unpublished installer', () => {
  assert.ok(website.includes('data-copy="skills/sentinel-auditor/"'));
  assert.match(website, /copy the skill folder from this repository/i);
  assert.match(website, /This website explains the skill; it does not run audits/i);
  assert.match(website, /mobile-nav-toggle/);
  assert.match(website, /ArrowRight/);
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

test('finding schema enforces all cross-field status rules', async (t) => {
  const staticOnly = schemaCases.valid.find((report) => report.status === 'static_only');
  const verified = schemaCases.valid.find((report) => report.status === 'verified');
  const reproduced = structuredClone(staticOnly);
  reproduced.status = 'reproduced';
  reproduced.reproduction_status = 'reproduced';
  reproduced.evidence[0].type = 'reproduction_test';

  const failedVerification = structuredClone(staticOnly);
  failedVerification.status = 'failed_verification';
  failedVerification.verification_status = 'failed';

  for (const report of [staticOnly, reproduced, failedVerification, verified]) {
    assert.equal(validateFindingReport(report), true, JSON.stringify(validateFindingReport.errors));
  }

  const invalidCases = [
    ['static-only status claiming reproduction', () => ({ ...structuredClone(staticOnly), reproduction_status: 'reproduced' })],
    ['reproduced status without reproduction evidence', () => ({ ...structuredClone(reproduced), evidence: structuredClone(staticOnly.evidence) })],
    ['failed-verification status with a non-failed verification state', () => ({ ...structuredClone(failedVerification), verification_status: 'passed' })],
    ['verified report missing patch evidence', () => ({ ...structuredClone(verified), evidence: verified.evidence.filter((item) => item.type !== 'patch_diff') })],
    ['verified report missing verification evidence', () => ({ ...structuredClone(verified), evidence: verified.evidence.filter((item) => item.type !== 'verification_result') })],
    ['verified report with incomplete verification state', () => ({ ...structuredClone(verified), verification_status: 'incomplete' })],
  ];

  for (const [description, makeReport] of invalidCases) {
    await t.test(description, () => {
      assert.equal(validateFindingReport(makeReport()), false);
      assert.ok(validateFindingReport.errors.length > 0);
    });
  }
});

test('developer CLI validates reports and prints the schema without executing repository code', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'sentinel-cli-'));
  try {
    const validPath = path.join(tempDir, 'valid.json');
    const invalidPath = path.join(tempDir, 'overclaim.json');
    await writeFile(validPath, JSON.stringify(schemaCases.valid[0]));
    await writeFile(invalidPath, JSON.stringify(schemaCases.invalid_overclaims[0]));

    const valid = spawnSync(process.execPath, [cliPath, 'validate-report', validPath], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /Valid finding report/);
    assert.match(valid.stdout, /not established/i);

    const invalid = spawnSync(process.execPath, [cliPath, 'validate-report', invalidPath], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Invalid finding report/);

    const schema = spawnSync(process.execPath, [cliPath, 'schema'], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(schema.status, 0, schema.stderr);
    assert.equal(JSON.parse(schema.stdout).$schema, 'https://json-schema.org/draft/2020-12/schema');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('CLI fails closed on malformed, missing, oversized, or unsupported inputs', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'sentinel-errors-'));
  try {
    const malformedPath = path.join(tempDir, 'malformed.json');
    const oversizedPath = path.join(tempDir, 'oversized.json');
    await writeFile(malformedPath, '{"incomplete":');
    await writeFile(oversizedPath, ' '.repeat(1024 * 1024 + 1));

    const malformed = spawnSync(process.execPath, [cliPath, 'validate-report', malformedPath], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(malformed.status, 2);
    assert.match(malformed.stderr, /not valid JSON/);

    const missing = spawnSync(process.execPath, [cliPath, 'validate-report', path.join(tempDir, 'missing.json')], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /ENOENT/);

    const oversized = spawnSync(process.execPath, [cliPath, 'validate-report', oversizedPath], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(oversized.status, 2);
    assert.match(oversized.stderr, /1 MiB size limit/);

    const extra = spawnSync(process.execPath, [cliPath, 'validate-report', malformedPath, 'unexpected'], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(extra.status, 2);
    assert.match(extra.stdout, /Usage:/);

    const unknown = spawnSync(process.execPath, [cliPath, 'unknown-command'], { cwd: repoPath, encoding: 'utf8' });
    assert.equal(unknown.status, 2);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('inspect inventories this real repository without reading or executing source files', () => {
  const inspected = spawnSync(process.execPath, [cliPath, 'inspect', repoPath, '--json'], { cwd: repoPath, encoding: 'utf8' });
  assert.equal(inspected.status, 0, inspected.stderr);
  const inventory = JSON.parse(inspected.stdout);
  assert.equal(inventory.kind, 'repository_inventory');
  assert.equal(inventory.read_only, true);
  assert.equal(inventory.source_contents_read, false);
  assert.deepEqual(inventory.commands_executed, []);
  assert.ok(inventory.files_counted > 0);
  assert.ok(inventory.project_markers.includes('package.json'));
  assert.ok(inventory.language_file_counts.javascript > 0);
  assert.match(inventory.limitations.join(' '), /not a bug\/security audit/i);
});

test('scan exposes missing scanners as skipped rather than clean', () => {
  const scanned = spawnSync(process.execPath, [cliPath, 'scan', repoPath, '--json'], {
    cwd: repoPath,
    encoding: 'utf8',
    env: { ...process.env, PATH: '' },
    timeout: 5000,
  });
  assert.equal(scanned.status, 1, scanned.stderr);
  const result = JSON.parse(scanned.stdout);
  assert.equal(result.status, 'skipped');
  assert.ok(result.scanners.every((scanner) => scanner.status !== 'success'));
  assert.match(result.limitations.join(' '), /do not imply a clean scan/i);
});

test('scan normalizes Semgrep and Ruff findings without executing target project scripts', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'sentinel-scan-test-'));
  try {
    const target = path.join(tempDir, 'target');
    const fakeBin = path.join(tempDir, 'bin');
    await mkdir(path.join(target, 'src'), { recursive: true });
    await mkdir(fakeBin);
    await writeFile(path.join(target, 'package.json'), JSON.stringify({ scripts: { preinstall: 'touch SHOULD_NOT_EXIST' } }));
    await writeFile(path.join(target, 'src', 'example.js'), 'eval(userInput);\n');
    await writeFile(path.join(target, 'src', 'example.py'), 'import os\n');
    const mockSemgrep = path.join(fakeBin, 'semgrep');
    await writeFile(mockSemgrep, `#!${process.execPath}\nconst file = process.argv.find((arg) => arg.endsWith('.js'));\nconsole.log(JSON.stringify({ version: 'mock-semgrep', errors: [], results: [{ path: file, start: { line: 1 }, end: { line: 1 }, check_id: 'sentinel.javascript.dynamic-eval', extra: { severity: 'ERROR', message: 'Dynamic evaluation', lines: 'eval(userInput);' } }] }));\n`);
    await chmod(mockSemgrep, 0o755);
    const mockRuff = path.join(fakeBin, 'ruff');
    await writeFile(mockRuff, `#!${process.execPath}\nif (process.argv[2] === '--version') console.log('ruff mock-ruff'); else console.log(JSON.stringify([{ code: 'F401', message: 'Unused import', filename: process.argv.at(-1), location: { row: 1, column: 1 }, end_location: { row: 1, column: 10 } }]));\n`);
    await chmod(mockRuff, 0o755);
    const mockGitleaks = path.join(fakeBin, 'gitleaks');
    await writeFile(mockGitleaks, `#!${process.execPath}\nconst fs = require('node:fs'); const report = process.argv[process.argv.indexOf('--report-path') + 1]; fs.writeFileSync(report, JSON.stringify([{ File: 'src/example.js', StartLine: 1, EndLine: 1, RuleID: 'generic-api-key', Description: 'API key detected', Secret: 'SHOULD_BE_REDACTED' }]));\n`);
    await chmod(mockGitleaks, 0o755);
    const mockOsv = path.join(fakeBin, 'osv-scanner');
    await writeFile(mockOsv, `#!${process.execPath}\nconsole.log(JSON.stringify({ results: [] }));\n`);
    await chmod(mockOsv, 0o755);
    const mockTrivy = path.join(fakeBin, 'trivy');
    await writeFile(mockTrivy, `#!${process.execPath}\nconsole.log(JSON.stringify({ Results: [{ Target: 'src/example.js', Secrets: [{ RuleID: 'generic-secret', Title: 'Secret candidate', Severity: 'HIGH' }] }] }));\n`);
    await chmod(mockTrivy, 0o755);

    const scanned = spawnSync(process.execPath, [cliPath, 'scan', target, '--json'], {
      cwd: repoPath,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}${path.delimiter}${process.env.PATH}` },
      timeout: 5000,
    });
    assert.equal(scanned.status, 0, scanned.stderr);
    const result = JSON.parse(scanned.stdout);
    assert.equal(result.kind, 'static_security_scan');
    assert.equal(result.status, 'success');
    assert.equal(result.scanner_version, 'mock-semgrep');
    assert.equal(result.findings.length, 4);
    assert.deepEqual(result.scanners.map(({ status }) => status), ['success', 'success', 'success', 'success', 'success']);
    const semgrepFinding = result.findings.find(({ detection_method }) => detection_method.source === 'Semgrep');
    const ruffFinding = result.findings.find(({ detection_method }) => detection_method.source === 'Ruff');
    const gitleaksFinding = result.findings.find(({ detection_method }) => detection_method.source === 'Gitleaks');
    const trivyFinding = result.findings.find(({ detection_method }) => detection_method.source === 'Trivy');
    assert.equal(semgrepFinding.status, 'static_only');
    assert.equal(semgrepFinding.reproduction_status, 'not_attempted');
    assert.equal(semgrepFinding.verification_status, 'not_attempted');
    assert.equal(semgrepFinding.location.path, 'src/example.js');
    assert.equal(semgrepFinding.location.revision, 'working-tree (unpinned)');
    assert.equal(ruffFinding.finding_type, 'code_quality');
    assert.equal(ruffFinding.location.path, 'src/example.py');
    assert.equal(gitleaksFinding.finding_type, 'secret');
    assert.equal(gitleaksFinding.evidence[0].redacted, true);
    assert.equal(trivyFinding.finding_type, 'secret');
    assert.equal(trivyFinding.evidence[0].redacted, true);
    for (const finding of result.findings) assert.equal(validateFindingReport(finding), true, JSON.stringify(validateFindingReport.errors));
    assert.equal(await import('node:fs/promises').then(({ access }) => access(path.join(target, 'SHOULD_NOT_EXIST')).then(() => true, () => false)), false);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
