# Sentinel website requirements

## Product intent

Present Sentinel as an evidence-first repository bug-auditing skill for coding agents. The site is a product and documentation surface for the agent skill, not the full audit engine.

## Required experience

- A clear hero with one primary action: install the skill.
- An interactive workflow that distinguishes scan, investigate, reproduce, patch, and verify.
- A visual evidence model explaining severity, confidence, reproduction, and verification as separate signals.
- Copyable installation guidance with a small, honest usage example.
- Supported language/tooling surface: Python, JavaScript, TypeScript, Semgrep, Ruff, pytest; planned adapters are labeled planned.
- Security principles: immutable revisions, sandbox execution, bounded operations, prompt-injection defense, and human approval before merge.
- A status section that separates this implemented frontend slice from planned backend capabilities.
- Responsive behavior from mobile through large desktop.

## Trust constraints

- Never claim the backend audit engine is implemented in this website slice.
- Never present sample findings as live repository findings.
- Never use customer logos, testimonials, certifications, uptime, benchmark, or security claims without evidence.
- Never equate model confidence with proof or call a patch verified without deterministic gates.
- Prefer the language in the CTO spec: detected, static-only, reproduced, patch candidate, verification incomplete, and verified only after gates pass.

## Interaction requirements

- Workflow tabs update the step copy and evidence card without a route change.
- Install copy button provides a visible confirmation and copies the command when browser permissions allow.
- Mobile navigation remains usable without horizontal overflow.
