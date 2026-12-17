# Implementation status

Updated: 2026-12-17

## Task 0 — repository reconnaissance

**Status:** complete

- The supplied GitHub repository contained only `README.md` with the title `Sentinal-T1-` and one initial commit.
- No existing frontend, backend, tests, dependency manifest, or reusable implementation was present.
- The supplied CTO specification is the product source of truth.
- Runtime versions and actual test commands are recorded in the completion notes below as they become available.

## Task 1 — managed web project and frontend slice

**Status:** complete for this milestone

Implemented:

- Responsive single-page product/documentation experience.
- Hero positioning Sentinel as an evidence-first bug-auditing skill for coding agents.
- Interactive five-step workflow: scan, investigate, reproduce, patch, verify.
- Evidence model with separate severity, confidence, reproduction, and verification fields.
- Copyable installation snippet and usage example.
- Supported language/tooling surface with planned adapters clearly labeled.
- Security principles and honest capability boundaries.
- Product status panel distinguishing frontend implemented work from planned backend milestones.
- Route manifest, project architecture, and persistent requirements documentation.

Not implemented:

- Repository ingestion, scanner execution, persistence, API, sandbox, worker, agent runtime, patch generation, verification engine, or MCP server.
- Live findings or real repository data in the website preview.
- Authentication, database, or server features.

Validation to run:

- `npm install`
- `npm run build`
- managed preview HTTP check for `/` and `/manus-routes.json`
- visual screenshot review at desktop and mobile widths

Validation completed:

- `npm install` completed successfully; 14 packages audited and 0 vulnerabilities reported.
- `npm run build` completed successfully with Vite 6.4.6; output was generated in `dist/`.
- `curl -fsS http://127.0.0.1:3000/` returned the Vite document shell.
- `curl -fsS http://127.0.0.1:3000/manus-routes.json` returned the declared home route JSON.
- Managed preview process is running on port 3000.
- Desktop screenshot review completed at 1440px; mobile screenshot review completed at 390px. Layout hierarchy, responsive stacking, workflow panel, code block, and status card are visible at both sizes.
- No automated interaction test suite exists yet; workflow and copy-button behavior remain manually verified in the browser preview.

## Next recommended vertical slice

Implement the CLI/backend evidence contract from the CTO spec before connecting dashboard data. The next product milestone should ingest a pinned local repository, run at least two deterministic scanners, persist normalized findings, and expose a truthful JSON report.

## Delivery note

The managed Webdev project was committed and pushed to its canonical remote, and the production build declaration now points to `dist/`. The supplied GitHub checkout contains the same implementation in local commit `057eca4`; its fetch remote remains the user-provided GitHub URL, but the execution environment rewrote the push remote to the managed project and rejected the push as non-fast-forward. No force-push was attempted.

The site copy was edited again to remove launch-page filler and replace slogan-like headings with direct descriptions of the workflow. The supplied GitHub repository is now pushed successfully on `main` at merge commit `3d6ee26`; the original GitHub root commit was preserved and no force-push was used.

## Task 2 — reusable auditor skill and truthful onboarding

**Status:** complete

**Acceptance criteria:** Add a self-contained coding-agent skill for evidence-based bug auditing; make README accurately explain how to use it and distinguish the skill from the unimplemented product engine; run a project build and inspect the diff.

**Implemented:**

- Added `skills/sentinel-auditor/SKILL.md` with the audit workflow, evidence/state distinctions, untrusted-repository and execution boundaries, and structured finding fields.
- Rewrote `README.md` to document the skill directory, remove the unverified `npx skills add sentinel-auditor` package command, explain that the web app is a static product site, and list engine capabilities that remain absent.

**Validation performed:**

- `npm ci` — passed; 15 packages audited, 0 vulnerabilities reported.
- `npm run build` — passed with Vite 6.4.6; generated static `dist/` output.
- `git diff --check` — passed.
- Skill metadata and content manually inspected. Changes for this task are limited to README, the new skill directory, and this status entry.

**Not checked:** No automated skill parser or audit-engine tests exist. No scanner, sandbox, or package publication was attempted. The remote GitHub push was completed as a separately authorized follow-up at commit `772cea8`; historical managed deployment/push claims above were not independently verified during Task 2.

## Current scope summary

**Usable now:** The skill instructions can be copied into an agent's supported skills directory. The static Vite site can be built locally. The CLI can inventory repositories, run bounded optional Semgrep/Ruff scans, pin local Git `HEAD`, and persist a truthful local JSON audit bundle.

**Still unimplemented:** PostgreSQL/API persistence, remote/ZIP ingestion, worker restart orchestration, sandbox provider, patch executor, verification engine, MCP, and live findings UI. These remain future work, not implied by the website or skill instructions.

## Task 3 — honest skill onboarding and prototype conformance

**Status:** complete

**Acceptance criteria:** Remove the website's unpublished npm install command, provide usable repository-local skill instructions consistent with the README, add automated checks for the skill contract, and validate the static prototype.

**Implemented:**

- Replaced the website's `npx skills add sentinel-auditor` preview with the copyable `skills/sentinel-auditor/` path, agent-neutral destination guidance, and a truthful note that the site does not run audits.
- Added a zero-dependency `npm test` script using Node's built-in test runner and three contract checks for skill metadata/states, safety boundaries, and install-copy consistency.
- Documented the test command in README.

**Validation performed:**

- `npm test` — passed, 3 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Not checked:** Browser-based visual/clipboard testing was not repeated; there is no automated browser interaction suite. No audit engine or scanner was added.

## Task 4 — synthetic status evaluation fixtures

**Status:** complete

**Acceptance criteria:** Add safe, non-executing examples for `static_only`, `unconfirmed`, and `reproduced`; include expected report fields, evidence, and limitations; test mappings without treating fixture content as real evidence.

**Implemented:**

- Added `tests/fixtures/evaluation-cases.json` with three synthetic expected reports and an explicit disclaimer. The reproduced case is a hypothetical scenario only; no target test was run.
- Extended the skill instructions and README to say fixture data is not real audit evidence.
- Added a contract test validating all three mappings, required report evidence/limitations, and the fixture-only disclaimer.

**Validation performed:**

- `npm test` — passed, 4 tests. An initial assertion did not match the disclaimer's wording; it was corrected and the full test suite then passed.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Not checked:** No repository code or fixture code was executed; no scanner or audit engine exists. The examples are illustrative, not evidence from real audits.

## Task 5 — versioned finding-report JSON Schema

**Status:** complete

**Acceptance criteria:** Add a versioned, tool-agnostic report schema; keep status, severity, confidence, reproduction, and verification separate; require location, detection method, evidence, and limitations; reject a `verified` claim that lacks passing verification and both patch/verification evidence; test valid and overclaimed examples.

**Implemented:**

- Added `schemas/finding-report.schema.json` (JSON Schema Draft 2020-12, version `1.0.0`) with enums, required fields, bounded confidence, and state-specific evidence constraints for static-only, reproduced, verified, and failed-verification reports.
- Added Ajv 8 as a development dependency and schema examples in `tests/fixtures/report-schema-cases.json`, including valid static-only/verified structures and an invalid verified overclaim.
- Added Ajv tests, documented schema use and its limits in the skill, and updated README installation/test notes.

**Validation performed:**

- `npm test` — passed, 5 tests, no Ajv strict-mode warnings.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Important limit:** Schema validity enforces structure and selected consistency rules only; it cannot establish that evidence is authentic or commands actually ran. The schema-valid `verified` example is explicitly synthetic and must never be presented as a real verification result.

## Task 6 — cross-field test matrix, local CLI, and Claude Code skill

**Status:** complete

**Acceptance criteria:** Add positive and negative tests for schema state rules; provide a developer CLI and Claude Code project-skill integration; exercise the CLI against real repository files without running repository code; clearly distinguish report validation from auditing.

**Implemented:**

- Expanded tests to cover valid `static_only`, `reproduced`, `failed_verification`, and `verified` reports and reject each mismatched state/evidence combination (static-only with reproduced status; reproduced without reproduction evidence; failed-verification without failed state; verified missing patch evidence, verification evidence, or passed status).
- Added `bin/sentinel-auditor.js` with read-only `validate-report` and `schema` commands, exposed through `npm run sentinel` and the local executable bin entry. It enforces a 1 MiB report size cap and never executes target-repository commands.
- Added `.claude/skills/sentinel-auditor/SKILL.md` as a project skill, kept byte-for-byte synchronized with the canonical skill, and documented `/sentinel-auditor` invocation. Claude Code skill directory/frontmatter behavior was checked against Anthropic's official skills docs.
- Added CLI tests that validate the synthetic report examples and schema file from this real checkout; the test runner only reads report JSON and invokes the validator, not project scripts or source code under audit.
- Updated README to say explicitly that the CLI validates report structure but does not scan repositories.

**Validation performed:**

- `npm test` — passed, 13 tests including six negative state-rule subtests, CLI valid/invalid report cases, and schema output.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.
- CLI was exercised against files in this repository's synthetic fixtures/schema. No source-code audit was run and no claim about this repository's bug status is made.

**Not implemented:** Scanner execution, repository bug-audit command, sandbox, patching, verification engine, published npm package, Claude Code plugin, or MCP integration. The CLI is a local report validator and file inventory only.

## Next defined task

## Task 7 — CLI trust boundaries and agent-facing repository inventory

**Status:** complete

**Acceptance criteria:** Validate malformed, missing, and oversized reports as errors; reject unsupported/extra CLI arguments; preserve fail-closed schema validation; add an agent-usable read-only real-repository operation without executing target code.

**Implemented:**

- Added `inspect <repository-path> [--json]`, which counts file extensions and root project markers. It skips symlinks and common generated/vendor directories, stops at 5,000 files and depth 8, and explicitly reports that it read no source contents and executed no commands.
- Expanded CLI integration tests for malformed JSON, missing paths, >1 MiB input, extra arguments, unsupported `scan`, invalid report overclaims, and a JSON inventory of this real Sentinel repository.
- Kept all repository checks read-only; tests use temporary report files and inspect directory entries only.
- Updated README examples and limits. There remains no `audit` or `scan` command; inventory is not bug detection.

**Validation performed:**

- `npm ci` — passed; 20 packages audited, 0 vulnerabilities reported.
- `npm test` — passed, 15 tests including 6 negative cross-field subtests; malformed/missing/oversized and unsupported CLI inputs failed as expected.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.
- `node ./bin/sentinel-auditor.js inspect . --json` — passed on this repository: counted 20 files, found `package.json`, identified JavaScript/TypeScript extensions, and returned `source_contents_read: false` and `commands_executed: []`.
- CLI integration test additionally confirms `validate-report` accepts a valid fixture and rejects a malformed verified overclaim.

**Not tested:** Unreadable-file permission behavior was not tested (the execution environment may run with elevated permissions). No source was opened, no package scripts in a target repository were run, and no bugs/security findings were assessed.

## Task 8 — bounded static security scanner

**Status:** complete for the initial local Semgrep slice

**Acceptance criteria:** Add a real bounded scanner adapter and CLI command, never execute target repository code, normalize results as static-only, test on a real repository, document the prerequisite and limits, and push the completed work.

**Implemented:**

- Added an optional Semgrep subprocess adapter with a Sentinel-owned local rule pack for JavaScript/TypeScript `eval`, `new Function`, and Python `subprocess` calls using `shell=True`.
- The adapter stages only supported source extensions in a temporary directory; skips symlinks and common generated/vendor directories; limits depth to 8, files to 1,000, each file to 1 MiB, aggregate source to 25 MiB, output to 4 MiB, and runtime to 120 seconds. It uses explicit arguments, `shell: false`, an isolated temporary cache/home, disables metrics, and does not use repository rules/configuration.
- Added `scan <repo> [--json]`, JSON normalization to `static_only`, unpinned working-tree revision, unattempted reproduction/verification, bounded/redacted evidence, and nullable confidence when the scanner provides no calibrated confidence value.
- Updated both skill copies and README to state that Semgrep must be installed separately, that only the local narrow rules run, and that a clean result is not a security guarantee. Added the scanner's safety/availability contract to automated tests.

**Validation performed:**

- Semgrep 1.190.0 installed only in disposable `/tmp/sentinel-semgrep-venv`; no scanner dependency or auto-install behavior was added to the repository.
- `npm test` — passed, 16 tests (including mocked scanner behavior and proof that a fixture repository's package `preinstall` script is not run).
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.
- Real adapter scan of this Sentinel repository with Semgrep 1.190.0 — completed successfully, 5 supported files scanned, 0 findings. This is limited rule coverage, not a clean security audit.
- Real adapter scan against a disposable fixture containing three rule-matching code snippets — detected all 3 expected patterns. The snippets were only parsed by Semgrep; no repository code was executed. This test identified and corrected the initial multi-argument `new Function` rule gap.

**Known limitations / not implemented:**

- The ruleset is deliberately narrow and covers only three patterns in Python/JavaScript/TypeScript. At the Task 8 milestone, Ruff was not yet implemented; Task 9 adds it. Gitleaks, OSV-Scanner, Trivy, dependency inventory, persistence, fingerprints/deduplication, raw artifact storage, runtime sandbox, reproduction, and verification remain unimplemented.
- Repository code is read and copied into a temporary staging directory for static analysis. This is not a high-assurance isolation boundary for a hostile Semgrep binary or local host; Semgrep itself is an external prerequisite and its version is not pinned by the project.
- No finding on the real repository does not establish absence of vulnerabilities. Findings require manual review and remain static-only.

## Task 9 — second scanner adapter and focused UX improvements

**Status:** complete and pushed

**Spec alignment:** Continues the Phase 4 deterministic-scanner pipeline and the initial scanner order in Section 7.2 by adding Ruff alongside Semgrep. It does not claim the complete vertical slice: Tree-sitter indexing and persistence remain absent.

**Implemented:**

- Added an optional bounded Ruff adapter for Python using an isolated temporary source copy, isolated Ruff defaults, explicit argv, no shell, a 120-second timeout, and 4 MiB output cap. Ruff findings are `static_only` and separately classified as `code_quality` rather than confirmed bugs.
- Combined Semgrep and Ruff results in `scan`; per-tool availability and status are explicit. Missing tools or unsupported languages show `skipped`; a partial scan cannot be mistaken for full success. No test/build/install command from the target repository is run.
- Added a test proving unavailable scanners are reported as skipped, and integration coverage for normalized Semgrep/Ruff findings plus the preinstall-script non-execution check.
- Improved mobile navigation with an accessible toggle and close-on-navigation behavior, added keyboard arrow/Home/End operation and roving focus for workflow tabs, added visible focus styling, and clarified clipboard failure feedback.
- Updated the page's build-status copy to reflect the real local scanner milestone and label unavailable/planned features accurately; updated README, canonical/Claude skill contract, schema, and progress log.

**Validation performed:**

- `npm test` — passed, 17 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.
- Combined scan against this repository with Semgrep 1.190.0 and Ruff 0.17.8 — Semgrep succeeded over 6 supported files; Ruff was skipped because this repository has no Python files; overall status was correctly `partial`, with 0 findings. This is not a security-clean claim.
- Real combined scanner run against a disposable Python fixture — Semgrep 1.190.0 and Ruff 0.17.8 both succeeded; Ruff reported `I001` and `F401` as static-only code-quality candidates. No fixture source was executed.
- Scanner integration tests use mock binaries for deterministic output and prove neither project install scripts nor target source programs execute.
- Browser preview loaded successfully at desktop width; console interaction confirmed mobile menu open/close state, keyboard ArrowRight tab selection, tab-panel labeling, and live clipboard status. No phone-width screenshot/emulation was performed.

**Remaining / not checked:**

- Tree-sitter indexing, Gitleaks, OSV-Scanner, Trivy, storage, pinned revisions, runtime sandbox, reproduction, patching, and verification are not implemented. No production-grade isolation or exhaustive detection claim is made.

## Task 10 — immutable local audit bundle vertical slice

**Status:** partially_implemented

**Implemented:**

- Added `audit run <repository-path> [--json]` to pin the exact `HEAD` commit, scan a temporary `git archive` snapshot, abort if `HEAD` changes during the run, and remove the snapshot afterward.
- Added stable revision-bound finding IDs/fingerprints and SHA-256 evidence hashes.
- Persisted audit records under `.sentinel/audits/` with scanner states, limitations, revision identity, normalized findings, evidence, and an explicit `source_scripts_executed: false` marker.
- Preserved truthful skipped/partial/failed scanner states; skipped scanners return a non-zero audit status and are not represented as clean.
- Added an integration test using a disposable Git repository and a mocked Semgrep binary; the test reloads the persisted JSON in a separate file read.

**Validation performed:**

- `npm ci` — passed; 20 packages audited, 0 vulnerabilities.
- `npm test` — passed, 18 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.
- `node ./bin/sentinel-auditor.js audit run . --json` — ran against this Git repository and persisted a `skipped` audit because Semgrep was unavailable; no clean result was claimed.

**Known limitations:**

- Persistence is a local JSON bundle, not the charter's PostgreSQL/SQLAlchemy migration layer; this is an intentionally smaller checkpoint before introducing a backend.
- Snapshot support is local Git `HEAD` only. Remote URLs, ZIP digests, branch selection, cancellation, and restartable worker state remain unimplemented.
- Raw scanner stdout/stderr artifacts are not separately retained; normalized evidence summaries are hashed.

## Task 11 — bounded ZIP safety validation

**Status:** tested

**Implemented:**

- Added `validate-zip <archive.zip> [--json]` using a fixed, non-repository Python ZIP metadata inspector invoked without a shell.
- Rejects malformed archives, absolute paths, `..` traversal, symlinks, encrypted entries, nested archive suffixes, entries over 10 MiB, and archives over 5,000 entries or 100 MiB expanded size.
- Does not extract or execute archive contents.
- Added malicious fixtures covering traversal, absolute paths, nested archives, encrypted headers, symlinks, oversized entries, malformed files, and symlink archive paths.

**Validation performed:**

- `npm test` — passed, 21 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Known limitations:**

- This task validates ZIP metadata only; it is not yet connected to an upload endpoint or repository ingestion flow.
- The validator relies on `python3` and the standard-library `zipfile` module being available.
- Remote Git/SSRF defenses, Gitleaks, OSV-Scanner, and Trivy remain next Phase 2 tasks.

## Task 12 — Git URL SSRF preflight

**Status:** tested

**Implemented:**

- Added `validate-git-url <https-or-ssh-url> [--json]`.
- Allows only HTTPS and SSH, enforces ports 443/22, rejects credentials and raw path traversal, and resolves DNS before accepting a host.
- Rejects loopback, private, link-local, multicast, reserved, and unspecified IPv4/IPv6 results.
- Added deterministic tests for accepted URLs, unsafe schemes/credentials/ports/traversal, and blocked DNS results.

**Validation performed:**

- `npm test` — passed, 24 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Known limitations:**

- This is preflight validation only; no remote clone, redirect handling, DNS rebinding protection at connection time, or credential store exists yet.
- It relies on the host DNS resolver and must be enforced again immediately before every network connection in a future ingestion service.

## Task 13 — bounded Gitleaks secret scanner

**Status:** tested

**Implemented:**

- Added an optional Gitleaks adapter to the combined `scan` and `audit run` pipeline.
- Stages bounded regular files into a temporary directory, uses explicit arguments and `shell: false`, isolates cache/home directories, applies timeout/output/file/byte limits, and never runs repository scripts.
- Normalizes matches as `secret` / `static_only` findings with redacted evidence and explicit limitations.
- Missing Gitleaks is reported as `skipped`; scanner failures remain `failed` and cannot appear clean.
- Added mocked Gitleaks integration coverage proving normalized findings and redaction behavior.

**Validation performed:**

- `npm test` — passed, 24 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Known limitations:**

- Gitleaks is an optional external prerequisite and its version/rule-pack provenance is not yet captured from the binary.
- Secret validity, ownership, rotation state, and exploitability are not verified.
- OSV-Scanner, Trivy, raw artifact retention, and remote ingestion remain unimplemented.

## Task 14 — bounded OSV-Scanner dependency analysis

**Status:** tested

**Implemented:**

- Added an optional OSV-Scanner v2 adapter using `scan source --recursive --format json --verbosity error`.
- Copies only bounded supported dependency manifests into a temporary directory; skips symlinks, avoids repository scripts, applies file/byte/output/timeout limits, and uses `shell: false`.
- Normalizes OSV advisories as revision-ready `dependency` / `static_only` findings with advisory evidence and explicit reachability limitations.
- Missing OSV-Scanner is reported as `skipped`; non-zero scanner execution is `failed`.
- Added mocked OSV integration coverage alongside the existing scanner contract tests.

**Validation performed:**

- `npm test` — passed, 24 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Known limitations:**

- OSV-Scanner is an optional external prerequisite; scanner database/network policy and tool-version provenance are not yet persisted.
- Only dependency manifests are staged; no package installation or dependency resolution is performed by Sentinel.
- Trivy and raw scanner artifact retention remain separate tasks.

## Task 15 — optional bounded Trivy filesystem scanning

**Status:** tested

**Implemented:**

- Added an optional Trivy adapter using `trivy fs --format json --exit-code 0 --no-progress --scanners vuln,misconfig,secret`.
- Copies bounded regular files into a temporary directory, skips symlinks and generated/vendor directories, applies file/byte/output/timeout limits, isolates cache/home directories, and uses `shell: false`.
- Normalizes vulnerability, misconfiguration, and secret results as `static_only` findings with redacted secret evidence where applicable.
- Missing Trivy is reported as `skipped`; execution errors remain `failed`.
- Added mocked Trivy integration coverage and preserved the combined scanner status contract.

**Validation performed:**

- `npm test` — passed, 24 tests.
- `npm run build` — passed with Vite 6.4.6.
- `git diff --check` — passed.

**Known limitations:**

- Trivy is optional and its database/tool-version provenance is not yet persisted.
- This is filesystem analysis only; no container/image scan, runtime verification, or exploitability analysis is performed.
- Raw scanner artifact retention and the backend ingestion API remain unimplemented.
