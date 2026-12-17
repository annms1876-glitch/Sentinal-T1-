#!/usr/bin/env node
import { lstat, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { scanWithSemgrep } from './semgrep-scan.js';
import { scanWithRuff } from './ruff-scan.js';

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
  sentinel-auditor validate-report <report.json>
  sentinel-auditor schema

inspect reads directory entries only and reports project markers/file-type counts.
It does not read source files, execute tools, or identify bugs.
scan invokes available Semgrep and Ruff binaries on bounded temporary copies.
Missing scanners are reported as skipped; no repository scripts are executed.
validate-report checks JSON structure and selected status/evidence consistency.
It does not scan repositories or prove that evidence or verification is genuine.`);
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
      const extension = path.extname(entry.name).toLowerCase();
      const language = languageByExtension.get(extension);
      if (language) languageCounts[language] = (languageCounts[language] ?? 0) + 1;
      if (files.length >= maxInventoryFiles) {
        truncated = true;
        break;
      }
    }
  }

  const rootFiles = new Set((await readdir(root, { withFileTypes: true })).filter((item) => item.isFile()).map((item) => item.name));
  const markers = ['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'Gemfile', 'composer.json'].filter((name) => rootFiles.has(name));
  const result = {
    kind: 'repository_inventory',
    root: path.resolve(root),
    read_only: true,
    source_contents_read: false,
    commands_executed: [],
    files_counted: files.length,
    max_files: maxInventoryFiles,
    truncated,
    skipped_symlinks: true,
    skipped_directories: [...ignoredDirectories],
    project_markers: markers,
    language_file_counts: Object.fromEntries(Object.entries(languageCounts).sort(([a], [b]) => a.localeCompare(b))),
    limitations: ['This is filesystem inventory only, not a bug/security audit.', 'Language detection uses file extensions; generated or vendored code may remain.', ...(truncated ? ['Inventory stopped at the configured file limit.'] : [])],
  };

  if (jsonOutput) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Repository inventory: ${result.root}`);
    console.log(`Files counted: ${result.files_counted}${result.truncated ? ' (truncated)' : ''}`);
    console.log(`Project markers: ${markers.join(', ') || 'none detected'}`);
    console.log(`Language extensions: ${Object.entries(result.language_file_counts).map(([name, count]) => `${name}=${count}`).join(', ') || 'none detected'}`);
    console.log('Inventory only: no source content read, no commands executed, no bugs assessed.');
  }
}

async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === '--help' || command === '-h') {
    usage();
    return command ? 0 : 2;
  }

  if (command === 'schema') {
    process.stdout.write(await readFile(schemaPath, 'utf8'));
    return 0;
  }

  if (command === 'inspect') {
    const jsonOutput = rest.at(-1) === '--json';
    const paths = jsonOutput ? rest.slice(0, -1) : rest;
    if (paths.length !== 1 || paths[0].startsWith('-')) {
      usage();
      return 2;
    }
    await inspectRepository(path.resolve(process.cwd(), paths[0]), jsonOutput);
    return 0;
  }

  if (command === 'scan') {
    const jsonOutput = rest.at(-1) === '--json';
    const paths = jsonOutput ? rest.slice(0, -1) : rest;
    if (paths.length !== 1 || paths[0].startsWith('-')) {
      usage();
      return 2;
    }
    const results = await Promise.all([
      scanWithSemgrep(paths[0]).catch((error) => ({ scanner: 'semgrep', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
      scanWithRuff(paths[0]).catch((error) => ({ scanner: 'ruff', status: /not installed or not available on PATH/i.test(error.message) ? 'skipped' : 'failed', files_scanned: 0, findings: [], reason: error.message.slice(0, 500) })),
    ]);
    const available = results.filter((scanner) => scanner.status === 'success');
    const result = {
      kind: 'static_security_scan',
      status: available.length === 0 ? (results.some((scanner) => scanner.status === 'failed') ? 'failed' : 'skipped') : (available.length === results.length ? 'success' : 'partial'),
      scanner: 'Semgrep + Ruff',
      ...(available[0]?.scanner_version ? { scanner_version: available[0].scanner_version } : {}),
      target: path.resolve(paths[0]),
      files_scanned: Math.max(...results.map((scanner) => scanner.files_scanned)),
      scanners: results.map(({ scanner, status, scanner_version, files_scanned, reason }) => ({ name: scanner, status, ...(scanner_version ? { version: scanner_version } : {}), files_scanned, ...(reason ? { reason } : {}) })),
      findings: results.flatMap((scanner) => scanner.findings),
      limitations: ['Semgrep uses only Sentinel-owned local rules; Ruff uses isolated default Python lint rules.', 'Unavailable scanners are skipped and do not imply a clean scan.', 'Findings are static-only; no repository commands, runtime reproduction, or patch verification were performed.'],
    };
    if (jsonOutput) console.log(JSON.stringify(result, null, 2));
    else {
      console.log(`Static scan (${result.status}): ${result.findings.length} candidate(s) in ${result.files_scanned} file(s)`);
      for (const scanner of result.scanners) console.log(`Scanner ${scanner.name}: ${scanner.status}${scanner.version ? ` (${scanner.version})` : ''}${scanner.reason ? ` — ${scanner.reason}` : ''}`);
      for (const finding of result.findings) console.log(`${finding.severity} ${finding.location.path}:${finding.location.start_line} ${finding.title} [${finding.status}]`);
      for (const limitation of result.limitations) console.log(`Limit: ${limitation}`);
    }
    return 0;
  }

  if (command !== 'validate-report' || rest.length !== 1 || rest[0].startsWith('-')) {
    usage();
    return 2;
  }

  const reportPath = path.resolve(process.cwd(), rest[0]);
  const fileInfo = await stat(reportPath);
  if (!fileInfo.isFile()) throw new Error('Report path must be a regular file.');
  if (fileInfo.size > maxReportBytes) throw new Error('Report exceeds the 1 MiB size limit.');

  let report;
  try {
    report = JSON.parse(await readFile(reportPath, 'utf8'));
  } catch {
    throw new Error('Report is not valid JSON.');
  }

  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const validate = new Ajv2020({ allErrors: true }).compile(schema);
  if (!validate(report)) {
    console.error(`Invalid finding report: ${path.relative(process.cwd(), reportPath)}`);
    for (const error of validate.errors ?? []) {
      console.error(`  ${error.instancePath || '/'} ${error.message}`);
    }
    return 1;
  }

  console.log(`Valid finding report (schema ${schema.properties.schema_version.const}): ${path.relative(process.cwd(), reportPath)}`);
  console.log('Structural validity only; evidence authenticity and verification execution are not established.');
  return 0;
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(`sentinel-auditor: ${error.message}`);
  process.exitCode = 2;
});
