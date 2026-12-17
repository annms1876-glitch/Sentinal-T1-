#!/usr/bin/env node
import { lstat, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { scanWithSemgrep } from './semgrep-scan.js';
import { scanWithRuff } from './ruff-scan.js';
import { createGitSnapshot, persistAudit, runGit, sha256 } from './audit-store.js';
import { validateZipArchive } from './zip-safety.js';
import { validateGitUrl } from './git-url-safety.js';
import { scanWithGitleaks } from './gitleaks-scan.js';
import { scanWithOsv } from './osv-scan.js';
import { scanWithTrivy } from './trivy-scan.js';

const schemaPath = fileURLToPath(new URL('../schemas/finding-report.schema.json', import.meta.url));
const maxReportBytes = 1024 * 1024;
const maxInventoryFiles = 5000;
const ignoredDirectories = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.venv', 'venv']);
const languageByExtension = new Map([
  ['.py', 'python'], ['.js', 'javascript'], ['.jsx', 'javascript'], ['.mjs', 'javascript'], ['.cjs', 'javascript'],
  ['.ts', 'typescript'], ['.tsx', 'typescript'], ['.mts', 'typescript'], ['.cts', 'typescript'],
  ['.go', 'go'], ['.rs', 'rust'], ['.java', 'java'], ['.rb', 'ruby'], ['.php', 'php'], ['.cs', 'csharp'],
]);

function usage() {
  console.log(`Sentinel Auditor — read-only report utilities

Usage:
  sentinel-auditor inspect <repository-path> [--json]
  sentinel-auditor scan <repository-path> [--json]
  sentinel-auditor audit run <repository-path> [--json]
  sentinel-auditor validate-zip <archive.zip> [--json]
  sentinel-auditor validate-git-url <https-or-ssh-url> [--json]
  sentinel-auditor validate-report <report.json>
  sentinel-auditor schema

inspect reads directory entries only and reports project markers/file-type counts.
scan invokes available Semgrep and Ruff binaries on bounded temporary copies.
audit run pins Git HEAD, scans an immutable temporary archive, and persists .sentinel/audits/*.json.
Missing scanners are reported as skipped; no repository scripts are executed.
validate-report checks JSON structure and selected status/evidence consistency.
It does not prove that evidence or verification is genuine.`);
}

async function inspectRepository(root, jsonOutput) {
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Repository path must be a real directory, not a symbolic link.');
  const languageCounts = {};
  const files = [];
  const stack = [{ directory: root, depth: 0 }];
  let truncated = false;
  while (stack.length && !truncated) {
    const current = stack.pop();
    const entries = await readdir(current.directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current.directory, entry.name);
      if (entry.isDirectory()) {
        if (current.depth < 8 && !ignoredDirectories.has(entry.name)) stack.push({ directory: fullPath, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      files.push(path.relative(root, fullPath));
      const language = languageByExtension.get(path.extname(entry.name).toLowerCase());
      if (language) languageCounts[language] = (languageCounts[language] ?? 0) + 1;
      if (files.length >= maxInventoryFiles) { truncated = true; break; }
    }
  }
  const rootFiles = new Set((await readdir(root, { withFileTypes: true })).filter((item) => item.isFile()).map((item) => item.name));
  const markers = ['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'Gemfile', 'composer.json'].filter((name) => rootFiles.has(name));
  const result = { kind: 'repository_inventory', root: path.resolve(root), read_only: true, source_contents_read: false, commands_executed: [], files_counted: files.length, max_files: maxInventoryFiles, truncated, skipped_symlinks: true, skipped_directories: [...ignoredDirectories], project_markers: markers, language_file_counts: Object.fromEntries(Object.entries(languageCounts).sort(([a], [b]) => a.localeCompare(b))), limitations: ['This is filesystem inventory only, not a bug/security audit.', 'Language detection uses file extensions; generated or vendored code may remain.', ...(truncated ? ['Inventory stopped at the configured file limit.'] : [])] };
  if (jsonOutput) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Repository inventory: ${result.root}`);
    console.log(`Files counted: ${result.files_counted}${result.truncated ? ' (truncated)' : ''}`);
    console.log(`Project markers: ${markers.join(', ') || 'none detected'}`);
    console.log(`Language extensions: ${Object.entries(result.language_file_counts).map(([name, count]) => `${name}=${count}`).join(', ') || 'none detected'}`);
    console.log('Inventory only: no source content read, no commands executed, no bugs assessed.');
  }
}

async function runStaticScan(target) {
  const results = await Promise.all([
    scanWithSemgrep(target).catch((error) => ({ scanner: 'semgrep', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
    scanWithRuff(target).catch((error) => ({ scanner: 'ruff', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
    scanWithGitleaks(target).catch((error) => ({ scanner: 'gitleaks', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
    scanWithOsv(target).catch((error) => ({ scanner: 'osv-scanner', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
    scanWithTrivy(target).catch((error) => ({ scanner: 'trivy', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
  ]);
  const available = results.filter((scanner) => scanner.status === 'success');
  const failed = results.some((scanner) => scanner.status === 'failed');
  return { kind: 'static_security_scan', status: failed ? 'failed' : available.length === results.length ? 'success' : available.length ? 'partial' : 'skipped', scanner: 'Semgrep + Ruff + Gitleaks + OSV-Scanner + Trivy', ...(available[0]?.scanner_version ? { scanner_version: available[0].scanner_version } : {}), target: path.resolve(target), files_scanned: Math.max(...results.map((scanner) => scanner.files_scanned)), scanners: results.map(({ scanner, status, scanner_version, files_scanned, reason }) => ({ name: scanner, status, ...(scanner_version ? { version: scanner_version } : {}), files_scanned, ...(reason ? { reason } : {}) })), findings: results.flatMap((scanner) => scanner.findings), limitations: ['Semgrep uses only Sentinel-owned local rules; Ruff uses isolated default Python lint rules; Gitleaks scans bounded temporary copies with redaction; OSV-Scanner scans copied dependency manifests; Trivy scans bounded temporary copies.', 'Unavailable scanners are skipped and do not imply a clean scan.', 'Findings are static-only; no repository commands, runtime reproduction, or patch verification were performed.'] };
}

function fingerprintFinding(finding, revision, index) {
  const identity = [finding.detection_method?.source, finding.detection_method?.rule_id, finding.location?.path, finding.location?.start_line, finding.location?.end_line, finding.title, index].join('|');
  const id = `finding-${sha256(`${revision}|${identity}`).slice(0, 24)}`;
  return { ...finding, id, fingerprint: sha256(identity), location: { ...finding.location, revision }, evidence: finding.evidence.map((evidence) => ({ ...evidence, finding_id: id, revision, sha256: sha256({ revision, finding_id: id, summary: evidence.summary }) })) };
}

async function auditRun(repositoryPath, jsonOutput) {
  const root = path.resolve(repositoryPath);
  const snapshot = await createGitSnapshot(root);
  try {
    const scan = await runStaticScan(snapshot.snapshotRoot);
    const finalRevision = await runGit(['rev-parse', '--verify', 'HEAD^{commit}'], root);
    if (finalRevision !== snapshot.revision) throw new Error('Repository HEAD changed during the audit; results were discarded.');
    const findings = scan.findings.map((finding, index) => fingerprintFinding(finding, snapshot.revision, index));
    const evidence = findings.flatMap((finding) => finding.evidence);
    const audit = { kind: 'sentinel_audit', schema_version: '1.0.0', status: scan.status, repository: root, revision: { type: 'git_commit', sha: snapshot.revision, immutable: true }, scanners: scan.scanners, findings, evidence, report: { scanner_status: scan.status, findings_count: findings.length, limitations: scan.limitations }, execution: { source_scripts_executed: false, snapshot_type: 'git_archive', persisted_evidence: true } };
    const stored = await persistAudit(root, audit);
    const output = { ...stored.record, storage_path: stored.output };
    if (jsonOutput) console.log(JSON.stringify(output, null, 2));
    else console.log(`Audit ${stored.auditId}: ${scan.status}; revision ${snapshot.revision}; ${findings.length} finding(s); persisted at ${stored.output}`);
    return scan.status === 'success' ? 0 : scan.status === 'partial' || scan.status === 'skipped' ? 1 : 2;
  } finally {
    await rm(snapshot.snapshotRoot, { recursive: true, force: true });
  }
}

async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === '--help' || command === '-h') { usage(); return command ? 0 : 2; }
  if (command === 'schema') { process.stdout.write(await readFile(schemaPath, 'utf8')); return 0; }
  if (command === 'inspect') {
    const jsonOutput = rest.at(-1) === '--json'; const paths = jsonOutput ? rest.slice(0, -1) : rest;
    if (paths.length !== 1 || paths[0].startsWith('-')) { usage(); return 2; }
    await inspectRepository(path.resolve(process.cwd(), paths[0]), jsonOutput); return 0;
  }
  if (command === 'scan') {
    const jsonOutput = rest.at(-1) === '--json'; const paths = jsonOutput ? rest.slice(0, -1) : rest;
    if (paths.length !== 1 || paths[0].startsWith('-')) { usage(); return 2; }
    const result = await runStaticScan(paths[0]);
    if (jsonOutput) console.log(JSON.stringify(result, null, 2));
    else {
      console.log(`Static scan (${result.status}): ${result.findings.length} candidate(s) in ${result.files_scanned} file(s)`);
      for (const scanner of result.scanners) console.log(`Scanner ${scanner.name}: ${scanner.status}${scanner.version ? ` (${scanner.version})` : ''}${scanner.reason ? ` — ${scanner.reason}` : ''}`);
      for (const finding of result.findings) console.log(`${finding.severity} ${finding.location.path}:${finding.location.start_line} ${finding.title} [${finding.status}]`);
      for (const limitation of result.limitations) console.log(`Limit: ${limitation}`);
    }
    return result.status === 'success' ? 0 : result.status === 'failed' ? 2 : 1;
  }
  if (command === 'audit') {
    if (rest.length < 2 || rest.length > 3 || rest[0] !== 'run' || (rest.length === 3 && rest[2] !== '--json')) { usage(); return 2; }
    return auditRun(rest[1], rest[2] === '--json');
  }
  if (command === 'validate-zip') {
    const jsonOutput = rest.at(-1) === '--json'; const paths = jsonOutput ? rest.slice(0, -1) : rest;
    if (paths.length !== 1 || paths[0].startsWith('-')) { usage(); return 2; }
    const result = await validateZipArchive(paths[0]);
    if (jsonOutput) console.log(JSON.stringify(result, null, 2));
    else console.log(result.valid ? `ZIP accepted: ${result.files} file(s), ${result.expanded_bytes} expanded byte(s)` : `ZIP rejected: ${result.reason}`);
    return result.valid ? 0 : 1;
  }
  if (command === 'validate-git-url') {
    const jsonOutput = rest.at(-1) === '--json'; const values = jsonOutput ? rest.slice(0, -1) : rest;
    if (values.length !== 1 || values[0].startsWith('-')) { usage(); return 2; }
    const result = await validateGitUrl(values[0]);
    if (jsonOutput) console.log(JSON.stringify(result, null, 2));
    else console.log(`Git URL accepted for ${result.protocol.toUpperCase()} ${result.hostname}:${result.port}${result.pathname}`);
    return 0;
  }
  if (command !== 'validate-report' || rest.length !== 1 || rest[0].startsWith('-')) { usage(); return 2; }
  const reportPath = path.resolve(process.cwd(), rest[0]);
  const fileInfo = await stat(reportPath);
  if (!fileInfo.isFile()) throw new Error('Report path must be a regular file.');
  if (fileInfo.size > maxReportBytes) throw new Error('Report exceeds the 1 MiB size limit.');
  let report;
  try { report = JSON.parse(await readFile(reportPath, 'utf8')); } catch { throw new Error('Report is not valid JSON.'); }
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const validate = new Ajv2020({ allErrors: true }).compile(schema);
  if (!validate(report)) {
    console.error(`Invalid finding report: ${path.relative(process.cwd(), reportPath)}`);
    for (const error of validate.errors ?? []) console.error(`  ${error.instancePath || '/'} ${error.message}`);
    return 1;
  }
  console.log(`Valid finding report (schema ${schema.properties.schema_version.const}): ${path.relative(process.cwd(), reportPath)}`);
  console.log('Structural validity only; evidence authenticity and verification execution are not established.');
  return 0;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((error) => { console.error(`sentinel-auditor: ${error.message}`); process.exitCode = 2; });
