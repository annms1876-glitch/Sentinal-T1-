# Sentinel Auditor

Sentinel Auditor is a reusable, evidence-first bug-auditing skill for coding agents. It provides an operating procedure for investigating repository defects; it is **not** an audit engine, scanner, backend, sandbox, or promise of exhaustive detection.

## What is done

- `skills/sentinel-auditor/SKILL.md`: skill instructions for safe inspection, deterministic evidence, falsifiable hypotheses, reproduction boundaries, verification claims, and structured finding reports.
- Synthetic expected-report scenarios and conformance tests for `static_only`, `unconfirmed`, and hypothetical `reproduced` outcomes; fixtures are explicitly not real audit evidence.
- Versioned finding-report JSON Schema at `schemas/finding-report.schema.json`, with Ajv tests for valid reports and an invalid verification overclaim.
- A small read-only developer CLI to validate a finding report or print the schema; it does not audit repositories.
- A static Vite product site describing the workflow and labeling concept data and planned capabilities.
- Product requirements, frontend architecture, and implementation progress in `requirements.md`, `architecture.md`, and `docs/IMPLEMENTATION_STATUS.md`.

## What is not done

There is no full Sentinel audit engine: no repository ingestion service, API, persistence, worker, sandbox provider, patch executor, verification service, MCP server, or live audit data. The local CLI includes a Semgrep static-scan adapter but does not install Semgrep, run repository scripts, reproduce findings, or verify fixes. The report validator checks structure and selected status/evidence consistency only. The dashboard is concept content, not a real scan.

## Use the skill

Add `skills/sentinel-auditor` to your agent's skill location using that agent's documented installer, or copy the directory into its skills folder. Then ask the agent to audit a repository or investigate a suspected defect. Installer commands vary by agent; this repository is not published as an npm package.

For Claude Code, this repository includes the project skill at `.claude/skills/sentinel-auditor/SKILL.md`; invoke it with `/sentinel-auditor`. The copy is tested against the canonical skill file. See the [Claude Code skills documentation](https://code.claude.com/docs/en/skills) for project-skill behavior.

The skill prioritizes deterministic checks, treats repository content as untrusted input, and requires a permitted disposable environment before executing untrusted code. It distinguishes detections and hypotheses from reproduced failures and verified fixes. Confidence or a patch alone is not verification.

## Run the website locally

```bash
npm ci
npm run dev
```

Create a static production build with `npm run build`. The site is a Vite frontend, not the audit product itself. See `docs/IMPLEMENTATION_STATUS.md` for validation and remaining work.

Run the skill/install and report-schema checks with `npm test` (Node.js built-in test runner; Ajv is installed as a development dependency by `npm ci`).

The local developer CLI provides bounded inventory, an opt-in static scan, and report validation. Install Semgrep separately and make it available on `PATH` before using `scan`; no scanner is installed automatically. The scan uses only Sentinel-owned local rules and a bounded temporary copy of supported Python/JavaScript/TypeScript files. It does not run repository commands.

```bash
node ./bin/sentinel-auditor.js inspect . --json
node ./bin/sentinel-auditor.js scan . --json
node ./bin/sentinel-auditor.js validate-report ./finding-report.json
node ./bin/sentinel-auditor.js schema
```

`inspect` counts files and recognizes project markers by filename/extension only; it does not read source contents. `scan` reads eligible source files into a temporary staging directory and runs Semgrep static analysis only; each result is `static_only`, with reproduction and verification unattempted. Review rules and limitations in `rules/sentinel-security.yml`. Report validation checks structure and selected status/evidence consistency, not evidence authenticity or whether verification actually ran. No runtime `audit`, patch, or verification command is implemented.

## Contributing

Keep the skill small and tool-agnostic. Reuse mature tools instead of reimplementing scanners. Report exact commands and results, preserve user changes, and update `docs/IMPLEMENTATION_STATUS.md` after each completed task. Do not claim unsupported capabilities.

## License

The skill declares MIT. Add a repository-level `LICENSE` before treating that metadata as a complete license grant.
