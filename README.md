# Sentinel Auditor

Sentinel Auditor is a reusable, evidence-first bug-auditing skill for coding agents. It provides an operating procedure for investigating repository defects; it is **not** an audit engine, scanner, backend, sandbox, or promise of exhaustive detection.

## What is done

- `skills/sentinel-auditor/SKILL.md`: skill instructions for safe inspection, deterministic evidence, falsifiable hypotheses, reproduction boundaries, verification claims, and structured finding reports.
- Synthetic expected-report scenarios and conformance tests for `static_only`, `unconfirmed`, and hypothetical `reproduced` outcomes; fixtures are explicitly not real audit evidence.
- Versioned finding-report JSON Schema at `schemas/finding-report.schema.json`, with Ajv tests for valid reports and an invalid verification overclaim.
- A developer CLI for read-only repository inventory, optional Semgrep/Ruff/Gitleaks/OSV-Scanner/Trivy static scanning, immutable local-Git audit snapshots, local JSON audit bundles, and finding-report validation; it does not execute repository code or verify fixes.
- A bounded ZIP safety validator that rejects traversal, absolute paths, symlinks, nested archives, encrypted entries, and oversized archives before extraction.
- A Git URL preflight validator for HTTPS/SSH sources that rejects credentials, unsafe ports, path traversal, and DNS results in private or reserved address ranges.
- A static Vite product site describing the workflow and labeling concept data and planned capabilities.
- Product requirements, frontend architecture, and implementation progress in `requirements.md`, `architecture.md`, and `docs/IMPLEMENTATION_STATUS.md`.

## What is not done

There is no full Sentinel audit engine: no repository ingestion service, API, PostgreSQL persistence, worker, sandbox provider, patch executor, verification service, MCP server, or live dashboard data. The local CLI offers optional Semgrep and Ruff static adapters plus a local-Git `audit run` checkpoint that persists JSON under `.sentinel/audits/`; it does not install tools, run repository scripts, reproduce findings, or verify fixes. The report validator checks structure and selected status/evidence consistency only. The dashboard is concept content, not a live scan.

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

The local developer CLI provides bounded inventory, an opt-in static scan, and report validation. Install Semgrep, Ruff, Gitleaks, OSV-Scanner, and/or Trivy separately and make each available on `PATH`; no scanner is installed automatically. `scan` uses Sentinel-owned Semgrep rules, Ruff's isolated default Python lint rules, Gitleaks against bounded temporary copies, OSV-Scanner v2 against copied dependency manifests, and Trivy filesystem analysis against bounded temporary copies. Gitleaks findings are redacted; OSV and Trivy findings are dependency/configuration/secret candidates, all labelled `static_only`; secret validity, reachability, exploitability, and runtime impact are not verified. It never runs repository commands. Each tool's status is reported independently; missing tools or unsupported languages are marked `skipped`, never represented as a clean scan.

```bash
node ./bin/sentinel-auditor.js inspect . --json
node ./bin/sentinel-auditor.js scan . --json
node ./bin/sentinel-auditor.js audit run . --json
node ./bin/sentinel-auditor.js validate-zip ./upload.zip --json
node ./bin/sentinel-auditor.js validate-git-url https://github.com/org/repo.git --json
node ./bin/sentinel-auditor.js validate-report ./finding-report.json
node ./bin/sentinel-auditor.js schema
```

`inspect` counts files and recognizes project markers by filename/extension only; it does not read source contents. `scan` stages eligible files and invokes Semgrep for supported Python/JavaScript/TypeScript plus Ruff for Python; each result is `static_only`, with reproduction and verification unattempted. `audit run` pins local Git `HEAD`, scans a temporary archive, binds findings to that commit, hashes normalized evidence, and persists a JSON bundle. Its exit code is 0 only when all configured scanner results succeed; skipped/partial returns 1 and failed returns 2. Review `rules/sentinel-security.yml` and the Ruff default-rule scope before relying on coverage. Report validation checks structure and selected status/evidence consistency, not evidence authenticity or whether verification actually ran. No runtime reproduction, patch, or verification command is implemented.
`validate-zip` validates archive metadata without extracting files. It enforces 5,000 entries, 10 MiB per entry, and 100 MiB total expanded size. ZIP validation is not yet connected to a repository-ingestion API or upload store.
`validate-git-url` performs URL and DNS preflight only; it does not clone, follow redirects, or provide credentials. Redirect-time DNS validation remains required before remote ingestion is implemented.

## Contributing

Keep the skill small and tool-agnostic. Reuse mature tools instead of reimplementing scanners. Report exact commands and results, preserve user changes, and update `docs/IMPLEMENTATION_STATUS.md` after each completed task. Do not claim unsupported capabilities.

## License

The skill declares MIT. Add a repository-level `LICENSE` before treating that metadata as a complete license grant.
