# Rinde — AGENTS.md (run instructions)

**Status: pre-code, planning stage (2026-12-13).** This file will be kept in
sync with real setup/run steps as code lands — right now there is nothing to
run yet. See `internal/ROADMAP.md` for live build status.

## What this project is

Rinde is a multichain money app, Stellar-first: every balance is held in a
productive, yield-bearing position (Franklin Templeton's BENJI fund on
Stellar) and only converted at the exact moment it's spent, so money is never
idle between receiving it and spending it. Full product/architecture detail
lives in `internal/` — see `internal/PRD.md` and `internal/ARCHITECTURE.md`.

## Current state

- Project planning and architecture docs are complete (`internal/`).
- No contracts, API, or frontend code has been written yet — see
  `internal/ROADMAP.md` for the exact phase-by-phase checklist.
- Target network: Stellar testnet, Protocol 30 "Bell," Stellar CLI 30.0.1,
  Soroban Rust SDK 30.0.0.

## How to run (will be filled in as it becomes true)

Once contracts and the app exist, this section will contain:
- Environment setup (no secrets committed — `.env.example` only).
- One command to stand up the demo against testnet.
- Real deployed contract IDs and example tx hashes for verification.

## Limitations (kept honest, updated as the project grows)

- Custodial multichain wallet model — Rinde holds signing keys on the user's
  behalf (see `internal/SECURITY.md`). Testnet-only until a real legal/
  security review clears mainnet custody of real funds.
- Contracts will be unaudited at MVP/hackathon stage.
- Not every planned chain corridor (Solana, Arbitrum/Robinhood Chain) will
  necessarily be fully live at submission — this file will state plainly
  which are live vs. architecture-only, never overstate status.
