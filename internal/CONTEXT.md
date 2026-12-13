# Rinde — Project Context & Decision Log

> Living reference. Any agent (Claude or otherwise) picking up this repo should
> read this file FIRST, then `HANDOFF.md`, then whichever doc matches the work
> at hand. This file is the single source of truth for *why* things are the way
> they are. Update it whenever a real decision is made or reversed — don't let
> decisions live only in chat history.

Origin: built for **Stellar Hacks: Full Orbit** (DoraHacks, run on behalf of the
Stellar Development Foundation). Submissions open 2026-12-14 17:00, deadline
2026-12-29 21:00 UTC. **But this is not a throwaway hackathon project** — the
hackathon is the launchpad MVP for a real multi-chain fintech company.

---

## 1. What Rinde is (one sentence)

**Rinde is a multichain money app where your balance is never idle — every
dollar you hold keeps working (yielding) until the instant you spend it,**
starting on Stellar.

"Rinde" = Spanish, from *rendir/rendimiento*, "to yield." Chosen over "Fluye"
("flow") because yield — not flow — is the actual differentiator; competitors
already use "flow" as their metaphor.

## 2. The core thesis

**"Zero idle cash."** Most wallets and payment apps let your balance sit there
doing nothing between the moment you receive money and the moment you spend
it. Rinde keeps that balance in a productive, yield-bearing position (starting
with Franklin Templeton's **BENJI** tokenized money-market fund on Stellar) and
only converts/borrows the exact amount needed at the exact instant you spend —
same UX as a normal balance, but it was never idle.

## 3. The validated problem (don't restate the hackathon idea without this)

Two independently-confirmed data points, found separately, that corroborate
each other:
1. **General tokenized-equity market:** only ~2.6% of tokenized stocks are
   used as DeFi collateral (real RedStone 2026 research). Real assets sit on
   public chains, almost entirely idle.
2. **Stellar specifically:** RWA value on Stellar grew from ~$785M (Jan 2026)
   to ~$3-4B (Q3 2026), but Stellar's own DeFi TVL is only ~$187M. The chain's
   own real-asset liquidity barely touches its own DeFi.

Rinde's liquidation-bridge is explicitly framed (to judges, to investors, to
ourselves) as **inbound liquidity infrastructure for Stellar's RWA ecosystem** —
every user arriving from Solana/Arbitrum/elsewhere is new capital Stellar
didn't have, and every dollar that lands in a productive position instead of
idle shrinks that exact gap.

## 4. What we explicitly rejected and why (don't re-propose these)

- **"Aegis" — an oracle-safety-gated DeFi vault.** Rejected outright by the
  user ("i do not like this idea"). Technically sound but not what the user
  wants to build. Do not resurrect.
- **Custody-and-mint for cross-chain stocks (Option B).** Locking a real stock
  token in a vault on its native chain and minting an IOU on Stellar would make
  Rinde a de facto custodian/re-issuer of a *security* — broker-dealer/exchange
  regulatory exposure. Rejected.
- **Non-custodial-only wallet model (external wallet connect / passkey smart
  account as the *only* option).** This was the original plan (see history
  below) and has been **superseded** — see §6.
- **Scoping down to "one chain path, roadmap the rest."** The user explicitly
  overruled this: "we are building everything man we have enough time." Build
  sequencing still matters (highest-risk piece first) but scope was not cut.

## 5. FLOAT — the real product Rinde extends the philosophy of

`winsznx/float` is the **user's own live, public project** on Arbitrum One —
not a reference, not hypothetical. Four modes: **Send** (pay by handle),
**Split** (group tab, settle from whatever you hold), **Leash** (capped,
time-limited, revocable pull-based spending key), **Pledge** (lock funds
against a goal; a witness resolves it; a permissionless keeper slashes after a
grace period on timeout). Verified live contracts: `LeashManager`
(`0x63139db97859661CfDe4e6a0Af55Ab368a5b4091`), `PledgeVault`
(`0x925853a320914126DcFa0a3875D2722EeC60Fc9d`). Uses EIP-7702 to upgrade an EOA
into a smart account in place, Particle Universal Accounts, Magic Link email
wallets. Engineering discipline worth copying: chain is always authoritative
for money, DB is a read-cache only, every state-changing function emits a
named event, every regression gets a named test, an honest "Limitations"
section in the README.

**Rinde is not a port of FLOAT.** It is a new, Stellar-first, multichain
implementation of the same philosophy (chain-abstracted social money, never
idle, chain is truth), built with Rinde's own custodial wallet instead of
FLOAT's EOA-upgrade model, because Rinde does not assume the user already has
an EVM wallet.

## 6. LOCKED — Custody model: Rinde's own multichain custodial wallet

**Superseded decision, current as of 2026-12-13.** Earlier planning (hackathon
ideation phase) assumed a non-custodial model: external wallet connect
(Stellar Wallets Kit) for power users, or a passkey smart account (WebAuthn,
device-held keys) for everyone else — Rinde never holding keys.

**The user explicitly changed this.** Rinde now builds **its own custodial,
multichain wallet** — the product owns the wallet experience end-to-end, like
OKX Wallet or Phantom's in-app model, not a "connect your wallet" flow. No
external wallet connect is offered. Reasoning: onboarding a non-crypto-native
user ("mainstream fintech," not "DeFi power user") cannot start with "first,
go install a wallet extension and buy some XLM for gas." One account, one
password/passkey login, a wallet already exists the moment you sign up —
exactly like opening a Cash App or Revolut account, not like onboarding into
Web3.

- **Starts with Stellar**, but the wallet core is built as a **multichain
  adapter** from day one — a chain-agnostic key/account layer with a
  `ChainAdapter` interface implemented per chain (Stellar first; Solana and
  EVM/Arbitrum next, to support the liquidation router in §7).
- **"Custodial" does not mean "we casually store raw private keys in
  Postgres."** See `SECURITY.md` for the actual key-management architecture
  (envelope encryption via KMS at MVP stage, with a roadmap to MPC/TSS-based
  signing for production). This is an engineering recommendation to keep the
  custodial promise safe, not a walk-back of the custodial decision.
  **Open item: confirm with user before production rollout.**
  **Decision owner: user, locked for MVP build.**
- This is a real regulatory surface (money transmission / custodial wallet
  licensing varies by jurisdiction) that a throwaway hackathon project would
  ignore. Rinde does not ignore it — see `SECURITY.md` §"Regulatory posture."
  Hackathon MVP runs testnet-only and states this honestly; mainnet custody at
  real scale needs real legal review before launch, flagged explicitly as a
  precondition, not assumed away.

## 7. LOCKED — Cross-chain value arrival: liquidate-then-bridge

User sends an asset (stablecoin, tokenized stock, whatever) on its *native*
chain to an address Rinde controls. Rinde immediately liquidates it via a DEX
aggregator into a stablecoin on that chain, then bridges the stablecoin to
Stellar (Circle CCTP for Solana/Ethereum — confirmed testnet-live; Axelar/
LayerZero as alternates). What lands on Stellar is dollars, which go
productive (into BENJI). Rinde never touches securities custody on the source
chain beyond the instant of liquidation — no broker-dealer exposure.

Full scope (user's explicit call, overruling the cautious "scope down"
recommendation): the full multi-chain liquidation router (Solana + Arbitrum/
Robinhood Chain + bridge to Stellar) **and** the full native Soroban Send/
Split/Leash/Pledge rebuild. Build sequencing: liquidation/bridge router first
(highest unknown/risk), Soroban side in parallel (lower risk, moderate effort
per prior research).

## 8. Stellar-native mapping of FLOAT's modes

| FLOAT (EVM) | Rinde (Stellar/Soroban) |
|---|---|
| EIP-7702 Universal Account | Rinde custodial wallet account (Stellar keypair managed by Rinde's wallet core — see §6, `SECURITY.md`) |
| `LeashManager` | `stellar token approve` — ledger-enforced spending allowance, near-exact native equivalent |
| `PledgeVault` | Soroban escrow contract, same witness/deadline/slash pattern |
| Send/Split | MPP payments + muxed contract addresses (Protocol 30) for per-user accounting; settlement corroborated via Stellar RPC `queryEvents`, never trusted from DB alone |
| USDC as settlement hub | SEP-41 stablecoins (USDC now, EURC/USDT0 later) |
| (new) Productive balance layer | BENJI position behind the stablecoin balance; spend = borrow-against or instant-redeem |

## 9. Hackathon logistics (reference, not product decisions)

- **Prize pool:** $10,000 in XLM, top 10 (1st $3,000 … 10th $400).
- **Window:** submissions open 2026-12-14 17:00 UTC, deadline 2026-12-29 21:00
  UTC. Only work done in this window is scored — pre-window commits are prep.
- **Submission needs:** public repo, clear README/AGENTS.md run instructions,
  something that actually runs on Stellar (testnet or mainnet) with contract
  IDs/tx hashes judges can verify on-chain.
- **Judging (100 pts):** Working product 30, Innovation 25, Market fit 25,
  Code quality 20. Unverifiable = scored as not done.
- **Build target:** Protocol 30 "Bell" (muxed contract addresses, ML-DSA PQ
  sigs), Stellar CLI 30.0.1, Soroban Rust SDK 30.0.0, JS SDK 17.4.0, Node ≥22.12.
- Full resource map (oracles, bridges, wallets kits, dev tooling links) lives
  in the hackathon research scratchpad from project ideation; the load-bearing
  facts are folded into `ARCHITECTURE.md` and `PLAN.md` so this file doesn't
  need to repeat every URL.

## 9.5. LOCKED — Auth, PIN/biometric authorization, privacy posture, post-quantum (2026-12-13 follow-up)

Four more decisions locked in the same session as the custody pivot (§6),
answered together because they came as one follow-up batch:

- **Auth: two sign-up/login paths — Google OAuth and email+password.** Both
  converge to one session-cookie issuance step on our own backend (see
  `SECURITY.md` §5 for the full mechanism). No crypto-native "sign with your
  wallet" auth — consistent with §6, there's no external wallet to sign with.
- **A separate transaction-level authorization gate, distinct from login.**
  At the moment the wallet is generated (onboarding), the user sets a PIN or
  registers a device biometric (WebAuthn fingerprint/FaceID). Login gets you
  into the app; this gate is required before Wallet Core will actually sign
  anything. Two factors doing two different jobs, not one factor twice. See
  `SECURITY.md` §2.4 and `UX.md` §2.
- **Privacy (hidden balances/ZK, Gloam's lane): not building it ourselves.**
  Rinde's thesis is productive, not private — building a confidential-
  payments layer would mean re-building a friend's live product in a lane
  already confirmed non-overlapping (§11 open items). If real user demand
  for private balances shows up later, **partner/integrate Gloam's SDK**
  rather than build our own ZK stack. Not an MVP item either way.
- **Post-quantum signatures (ML-DSA, Protocol 30): yes, adopt this —
  separately from the privacy question, and for a specific reason.** Because
  Rinde is custodial, our KMS signs on behalf of every account at once — a
  bigger single target than any one non-custodial wallet. ML-DSA on the
  `StellarAdapter` is a direct mitigation for that custodial risk profile,
  not a cosmetic feature, and it's also a real Innovation-score/marketing
  angle ("quantum-safe custodial wallet"). Cheap to build in now, expensive
  to retrofit later — track as a near-term Wallet Core item, not MVP-blocking.
- **Onramp/offramp scope clarified:** the `ChainAdapter`/Arrive flow is a
  crypto→Stellar onramp (Solana/Arbitrum → Stellar), in MVP scope for one
  corridor. Symmetric crypto outbound (Stellar → another chain) is NOT yet
  scoped — a real possible addition, not assumed, needs an explicit decision
  before building. **Fiat on/offramp (bank/card rails) is a fully separate,
  licensed-partner integration** (SEP-24 anchor or a MoonPay/Transak-style
  provider) — stays Phase 2, same precondition status as mainnet custody
  itself (needs its own compliance review).

## 10. Standing workflow rules (do not violate these)

- **Never push directly to `main`.** Work on feature branches
  (`claude/<topic>`), open a PR per milestone, and **the user must explicitly
  review and approve before any merge to `main`.** Don't merge on your own
  judgment, ever.
- **No AI/Claude co-author lines** in any commit or PR for this project. User
  is sole author/contributor on record. This overrides the session's default
  attribution convention, per the user's explicit, standing instruction for
  this project specifically.
- **Commit identity:** `solutiono1 <174873861+solutiono1@users.noreply.github.com>`.
- **Repo:** `github.com/solutiono1/rinde` — fully separate from `iamsolution`.
  Never work inside `iamsolution` for this project.
- **Pace:** the user wants to move one step at a time and review before
  proceeding to the next big step (e.g. don't start writing contract code
  before the architecture/plan docs are reviewed). When in doubt, surface the
  decision point instead of plowing ahead through it.

## 11. Open items (keep this list current)

- [ ] User to review `internal/` docs created 2026-12-13 (PRD, ARCHITECTURE,
      UX, SECURITY, PLAN, ROADMAP, DEV_TOOLS, HANDOFF).
- [ ] Confirm custody architecture for production (KMS envelope encryption vs.
      MPC/TSS vs. third-party wallet-infra provider — see `SECURITY.md`).
- [ ] Decide testnet-only vs. mainnet for Stellar side at hackathon submission
      (current recommendation: testnet for submission, mainnet post-hackathon
      with conservative caps once custody review is done).
- [ ] Scaffold Stellar / Soroban project skeleton (not started yet — this is
      the next concrete coding milestone once docs are approved).
- [ ] Multi-chain liquidation router scoping detail (chain-by-chain DEX
      aggregator choice, bridge choice per corridor) — see `PLAN.md` §Phase 2.
- [ ] Re-check DoraHacks "Builds" tab after 2026-12-14 for real competing
      submissions.
- [ ] Watch gloam.trade for any pivot toward this lane (confirmed
      non-overlapping as of last check: Gloam = payment *privacy*, Rinde =
      productive-balance + multichain custody, different problem).
