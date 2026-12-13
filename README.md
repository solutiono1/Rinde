# Rinde

**Your money, any chain, always yielding.**

Rinde is a multichain money app, built Stellar-first: your balance is never
idle. Instead of sitting in a dead stablecoin balance, your money sits in a
productive, yield-bearing position and only converts to spendable cash at the
exact instant you spend it — same experience as a normal balance, it was just
never idle in between.

Built as the launchpad MVP for **Stellar Hacks: Full Orbit**, and continued
beyond it as a real product.

## Status

🚧 **Early/planning stage.** Product, architecture, UX, and security design
are complete — see [`internal/`](./internal) for the full set of living
design docs. Code has not started yet; follow [`internal/ROADMAP.md`](./internal/ROADMAP.md)
for real-time build status.

## What makes Rinde different

- **Its own multichain wallet.** No "connect your wallet" step, no seed
  phrase — Rinde provisions a wallet automatically at signup, starting on
  Stellar and built from day one as a multichain adapter.
- **Nothing sits idle.** Balances are held productively (via Stellar's BENJI
  tokenized money-market fund) instead of as a dead stablecoin balance.
- **Value arrives from any chain, invisibly.** Send a stablecoin or
  tokenized asset from Solana or Arbitrum; it lands on Stellar as a
  spendable, productive balance — no bridge UI, no gas prompt.
- **Four social-payments primitives**, Stellar-native: Send, Split, Leash
  (capped/revocable spending allowances), and Pledge (goal-locked funds with
  a witness and an automatic timeout slash).

## For developers / agents

Rinde ships a public API and an MCP server so agents can hold and spend a
capped, revocable allowance directly — see
[`internal/DEV_TOOLS.md`](./internal/DEV_TOOLS.md). Not live yet; tracked in
[`internal/ROADMAP.md`](./internal/ROADMAP.md).

## Docs

- [`internal/PRD.md`](./internal/PRD.md) — product requirements
- [`internal/ARCHITECTURE.md`](./internal/ARCHITECTURE.md) — system design
- [`internal/UX.md`](./internal/UX.md) — screens & flows
- [`internal/SECURITY.md`](./internal/SECURITY.md) — custody & threat model
- [`internal/PLAN.md`](./internal/PLAN.md) · [`internal/ROADMAP.md`](./internal/ROADMAP.md) — build plan & live status
- [`AGENTS.md`](./AGENTS.md) — run instructions (updated as code lands)

## License

TBD — will be set before the hackathon submission deadline.
