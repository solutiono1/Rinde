# Rinde — Build Plan

Status: **Draft v1 — 2026-12-13.** Sequencing reflects the user's explicit,
locked call to build the **full scope** (multi-chain liquidation router +
full native Soroban rebuild) rather than a cut-down version — see
`CONTEXT.md` §4/§7. Riskiest/least-known piece goes first; lower-risk pieces
run in parallel once there's enough scaffold to work against.

Today is 2026-12-13. Hackathon submissions open 2026-12-14 17:00 UTC,
deadline 2026-12-29 21:00 UTC. Only work inside that window is scored — this
plan's "Phase 0" below happens before the window opens and is prep, not
scored work.

## Phase 0 — Prep (now, pre-window, unscored)

- [x] Lock product decisions, name, repo (`CONTEXT.md`, this doc's siblings).
- [ ] Review of `internal/` docs by user (this milestone's PR).
- [ ] Decide KMS provider (`SECURITY.md` open item) so Phase 1 doesn't stall.
- [ ] Scaffold Stellar project skeleton on a feature branch (contracts +
      typed TS clients + React frontend in one command) — no custom
      business logic yet, just the skeleton running on testnet.
- [ ] Decide Solana vs Arbitrum/Robinhood Chain as the first Arrive corridor
      — current recommendation: **Solana first**, because Circle CCTP is
      confirmed testnet-live for Solana↔Stellar, which removes the
      bridge-choice unknown and lets the router be proven end-to-end on one
      well-understood corridor before adding a second.

## Phase 1 — Wallet Core + Soroban core modes (parallel-safe, lower risk)

Goal: a user can sign up, get a Rinde-custodied Stellar wallet automatically,
and use Send/Split/Leash/Pledge on testnet.

1. Wallet Core: `ChainAdapter` interface, `StellarAdapter` implementation,
   **Turnkey MPC/TSS key generation/signing path** (`SECURITY.md` §2.1) with
   ML-DSA post-quantum signing — both now in scope for the submission.
1.5. Auth (Google OAuth + email/password, Auth.js) and the PIN/biometric
   transaction-authorization gate (`SECURITY.md` §2.3/§5) — these gate
   every step below, build them early, not as an afterthought.
2. `rinde-send` + muxed-address resolution per account.
3. `rinde-leash` wrapping `stellar token approve`.
4. `rinde-pledge` escrow contract (witness/deadline/keeper-slash).
5. `rinde-split` (can be mostly off-chain record + repeated Send calls under
   the hood — don't over-engineer a dedicated contract if Send already
   covers the settlement mechanics).
6. Minimal indexer: poll `queryEvents` on an interval, write to the
   read-cache tables in `ARCHITECTURE.md` §5.
7. Onboarding + Home + Send + Leash + Pledge + Split screens (`UX.md` §2-7),
   wired to real testnet contracts — no mocked data, per FLOAT's own
   discipline and because judges score unverifiable claims as not done.

## Phase 2 — Liquidation / arrival router + symmetric offramp + fiat (highest risk, start early, run alongside Phase 1)

Goal: a user can send a stablecoin (or a non-stablecoin asset that gets
liquidated first) on Solana or any supported EVM chain to a Rinde deposit
address and see it arrive as a spendable, productive balance on Stellar —
and send it back out, and move between fiat and this balance via a
sandboxed partner flow. **Full scope, all in this phase, per the
2026-12-13 lock — nothing here is "architecture only."**

1. `SolanaAdapter`: deposit address derivation, incoming-transfer detection.
2. Liquidation step (if a non-stablecoin asset arrives): DEX aggregator call
   on Solana with a slippage limit (`SECURITY.md` §4).
3. Bridge step: Circle CCTP Solana→Stellar (confirmed testnet-live).
4. `arrival_jobs` state machine (idempotent, resumable — `ARCHITECTURE.md`
   §4/§5) so retries never double-credit.
5. Crediting: route the arrived stablecoin into `rinde-productive-balance`
   (BENJI) automatically.
6. Arrival tracker screen (`UX.md` §8) with real status states, not a bare
   spinner.
7. **Once Solana corridor is proven end-to-end:** roll out the `EVMAdapter`
   chain-by-chain, **order finalized 2026-12-13 by validated real traffic,
   not narrative fit** — Robinhood Chain first (highest-traffic chain for
   tokenized stocks specifically, our exact Arrive use case), then Ethereum
   (largest by stablecoin supply and RWA value by far), then Base, then
   Arbitrum, then Polygon (hosts BENJI itself), then Avalanche last
   (smallest stablecoin supply of the family) — each is config + testing
   on the same adapter codebase, not new engineering per chain.
8. **Symmetric offramp:** reuse each adapter's transfer/sign/broadcast path
   for Stellar → source-chain withdrawals, not just inbound Arrive.
9. **Fiat on/offramp:** integrate **MoonPay** (locked 2026-12-13) against
   **sandbox/staging credentials** — a real, complete flow (fiat → Rinde
   balance → BENJI, and the reverse), not a mocked screen. Live credentials
   are a post-hackathon swap once partner approval lands (`SECURITY.md` §6).

## Phase 3 — Productive balance deepening

1. `rinde-productive-balance`: route idle balance into BENJI automatically
   on credit (deposit, arrival, or receipt via Send).
2. Instant-redeem-at-spend: when a Send/Split/Leash spend needs liquid
   stablecoin and the balance is sitting in BENJI, redeem exactly the
   amount needed, execute the spend, leave the rest productive.
3. **Borrow-against-asset path is explicitly a fast-follow, not required
   for MVP/hackathon** (`PRD.md` §5) — don't let this block submission.

## Phase 4 — Polish, honesty, submission

1. README with real contract IDs/tx hashes, clear run instructions
   (judging requirement — `CONTEXT.md` §9).
2. Honest "Limitations" section (unaudited contracts, which corridors are
   live vs. still rolling out, borrow-against-asset not shipped, testnet
   only, fiat on/offramp runs on sandbox credentials not live money) —
   mirrors FLOAT's own disciplined pattern and is scored well by
   past-winner research on judging behavior.
3. Demo video (optional per rules, worth doing if time allows).
4. Final testnet deploy freeze + verification pass (every claim in the
   README must be checkable on-chain).
5. Submit before 2026-12-29 21:00 UTC.

## Phase 5 — Post-hackathon (not scored, but real business continuation)

1. Mainnet readiness review: swap MoonPay sandbox for live
   credentials once approved, legal review of custodial money-transmission
   AND fiat-partner exposure (`SECURITY.md` §6), conservative caps.
2. Developer/Agent portal depth (`DEV_TOOLS.md`) — API usage dashboard,
   webhook reliability, SDK publishing.
3. Re-check DoraHacks "Builds" tab + gloam.trade posture (`CONTEXT.md` §11
   open items).
4. Apply for Stellar Community Fund / SDF grants using hackathon placement
   as credibility, same as the original Aegis-era plan intended (the
   grant-application motion still applies even though the product changed).

## Sequencing rationale (why this order, not another)

- Phase 1 and Phase 2 run **in parallel**, not sequentially — the user's
  explicit instruction was not to scope anything out, and the technical
  research behind this plan found Phase 1's pieces (Soroban contracts, MPP,
  `token approve`) to be moderate-effort/well-documented, while Phase 2 (the
  router) is the real unknown. Starting Phase 2 early means its risk surfaces
  with the most runway left to react to it.
- Phase 3 depends on Phase 1's wallet/account layer existing, so it can't
  start first, but it's lower-risk than Phase 2 (BENJI is a known Stellar
  asset; this is mostly routing logic, not new cryptography or cross-chain
  surface).
- Phase 4 is last by definition — it's the "make it honestly presentable"
  pass, not where new product risk lives.
