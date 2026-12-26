# Rinde — Instructions for Claude Code sessions

Read `internal/HANDOFF.md` first, then `internal/CONTEXT.md`. Those two files
are authoritative over anything else in this repo, including this file, if
they ever conflict.

## Quick identity

- **Project:** Rinde — a multichain money app, Stellar-first, where balances
  are never idle (supplied to Blend, and borrowed against at the instant
  they're spent). Built as the MVP for Stellar Hacks: Full Orbit, then continued as a
  real company.
- **Repo:** `solutiono1/rinde`, fully separate from any `iamsolution` repo.

## Standing rules (see `internal/HANDOFF.md` §2 for full detail)

1. Never push directly to `main`. Feature branches only, PR per milestone.
2. User must explicitly approve a PR before it's merged to `main`.
3. No AI/Claude co-author lines in commits or PRs for this project.
4. Commit identity: `solutiono1 <174873861+solutiono1@users.noreply.github.com>`.
5. One step at a time — check in before big leaps, don't assume silence
   means approval to proceed past a real decision point.

## Where things live

- `internal/CONTEXT.md` — decision log, what's locked, what's rejected.
- `internal/PRD.md`, `ARCHITECTURE.md`, `UX.md`, `SECURITY.md` — product,
  system design, screens/flows, custody/threat model.
- `internal/PLAN.md`, `ROADMAP.md` — build sequencing and the live
  done/in-progress/not-started checklist. Trust `ROADMAP.md` over prose.
- `internal/DEV_TOOLS.md` — API/MCP server/SDK/CLI plan.
- `AGENTS.md` (this directory) — public-facing run instructions, kept in
  sync with whatever actually exists to run. The repo is no longer
  planning-stage: contracts are deployed to testnet, the API and the app
  both run, and the addresses are in the root README.
