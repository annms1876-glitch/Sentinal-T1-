#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const schemaPath = fileURLToPath(new URL('../schemas/finding-report.schema.json', import.meta.url));
const maxReportBytes = 1024 * 1024;

function usage() {
  console.log(`Sentinel Auditor — read-only report utilities

Usage:
  sentinel-auditor validate-report <report.json>
  sentinel-auditor schema

validate-report checks JSON structure and selected status/evidence consistency.
It does not scan repositories or prove that evidence or verification is genuine.`);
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
