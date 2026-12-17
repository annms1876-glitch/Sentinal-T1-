# Sentinel

Sentinel is an evidence-first bug-auditing skill for coding agents. Its intended workflow keeps scanner output, agent reasoning, reproduction, patch generation, and verification as separate states so an agent cannot call a change “fixed” without showing what actually ran.

## What is done in this milestone

This repository now contains the first frontend product slice: a responsive Vite site with a dark, technical visual system; a five-stage interactive audit workflow; an evidence model that separates severity, confidence, reproduction, and verification; copyable skill-install guidance; supported language and tooling notes; security principles; and a build-status view that clearly distinguishes implemented frontend work from planned backend work.

The project also includes `architecture.md`, `requirements.md`, and `docs/IMPLEMENTATION_STATUS.md` so future work can proceed in small, documented vertical slices. The managed preview is configured on port 3000, and `public/manus-routes.json` declares the home route.

## What is not done yet

The audit engine is not implemented in this milestone. There is no repository ingestion, scanner execution, PostgreSQL persistence, worker, sandbox, agent runtime, patch application, verification engine, MCP server, authentication, or live finding data. The dashboard-style content is explicitly labeled concept/sample data and must not be treated as a live audit.

The managed Webdev project is checkpointed and its static build is configured to output `dist/`. The supplied GitHub checkout also contains the complete implementation in local commit `057eca4`; no force-push was attempted when the environment rejected the push remote as non-fast-forward.

## Run locally

```bash
npm install
npm run dev
```

The production build is available with:

```bash
npm run build
```

## Product guardrails

Sentinel should only claim a finding is reproduced when a deterministic execution demonstrates the expected failure. Model confidence is not proof. A patch should only be called verified after the required before/after tests, regression checks, security checks, diff policy, and independent review gates pass. Repository content is untrusted input and must not be treated as agent instructions.

## Next recommended slice

Build the CLI/backend evidence contract first: ingest a pinned local repository, run at least two deterministic scanners, normalize and persist findings, and expose a truthful JSON report. Connect UI data only after that lifecycle exists.
