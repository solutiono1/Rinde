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
  `ChainAdapter` interface implemented per chain. **Full chain list, locked
  2026-12-13:** Stellar (primary), Solana (own adapter), and an EVM family
  under one `EVMAdapter` (same codebase, parameterized by RPC/chain ID) —
  Arbitrum, Robinhood Chain (an Arbitrum Orbit L2, same tooling), Ethereum
  mainnet, Base, Polygon, Avalanche. Adding more EVM chains after the first
  one works is config + testing, not new adapter engineering.
  **Rollout order, finalized 2026-12-13 by validated real-world traffic
  (not narrative fit):** Solana (1st corridor) → **Robinhood Chain (2nd —
  not by raw stablecoin supply, which is still young since its mainnet only
  launched July 2026, but because it's the single highest-traffic chain
  specifically for tokenized stocks, which is exactly our Arrive use case)**
  → Ethereum (by far the largest by both stablecoin supply, ~46% of global
  supply/~$41.6B native USDC, and RWA value) → Base (~$4.3-5.1B USDC,
  Coinbase-backed, cheap L2) → Arbitrum (~$2.8B USDC, shares Orbit tooling
  with Robinhood Chain) → Polygon (~$1.6B USDC, but notably hosts BENJI
  itself + Hamilton Lane and other institutional RWA issuers, so its real
  relevance exceeds its raw stablecoin number) → Avalanche (smallest of the
  family, ~$1.4B total stablecoin supply, mostly institutional pilot
  activity — last in queue).
- **"Custodial" does not mean "we casually store raw private keys in
  Postgres."** **Locked 2026-12-13: MPC/TSS custody via Turnkey ships with
  the hackathon MVP itself, not deferred to "production later."** Turnkey
  is an SDK integration, not a slow-approval product, so it's realistically
  buildable in the submission window — see `SECURITY.md` §2.2 (superseded
  from "funded-production roadmap" to "MVP"). KMS envelope encryption is
  kept documented as the fallback/simpler path if Turnkey integration hits
  a wall, not the primary plan anymore.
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

**Why liquidate-first, explicitly tied to §4's rejected "Option B":** this
is not an afterthought — it's the direct, deliberate alternative to the
"custody-and-mint" model already rejected in §4 (lock a real tokenized
stock in a vault on its native chain, mint an IOU representing it on
Stellar). Carrying the *stock itself* across chains, in any form, makes
Rinde a de facto custodian/re-issuer of a security — broker-dealer/
exchange-level regulatory exposure. Liquidating to cash *before* anything
crosses a bridge means Rinde only ever custodies cash and stablecoins
across chains, never a security — we capture the stock's *economic
value* as capital for Stellar's RWA/money-market ecosystem (via BENJI)
without ever taking on the legal shape of holding the RWA itself. This is
the precise distinction to use with judges/investors/partners: Rinde
feeds Stellar's RWA ecosystem with *capital*, not with other chains' RWA
tokens.

**How users earn (plain explanation, 2026-12-13):** fully automatic, no
"invest" button, no staking, no lockup. The moment cash lands in a user's
Rinde balance (fiat, bridged crypto, or liquidated stock — any of the
three Arrive doors), it's auto-routed into BENJI. BENJI pays a real yield
that moves with short-term interest rates (it's a money-market fund, not
a fixed-rate promise) — that yield accrues continuously and the user's
balance just ticks up over time, the same visual effect as a high-yield
savings account but computed on-chain. Rinde takes a small spread off
that yield before it reaches the user (see Business model below) and
passes the majority through. The instant the user spends, exactly the
amount being spent is redeemed out of BENJI back to cash — the rest of
the balance keeps earning, uninterrupted.

Full scope (user's explicit call, overruling the cautious "scope down"
recommendation): the full multi-chain liquidation router (Solana + the EVM
chain family above + bridge to Stellar) **and** the full native Soroban
Send/Split/Leash/Pledge rebuild. Build sequencing: liquidation/bridge router
first (highest unknown/risk), Soroban side in parallel (lower risk, moderate
effort per prior research).

**Symmetric offramp (Stellar → another chain) — locked 2026-12-13, in scope
for the hackathon submission itself**, not left as architecture-only.

**Fiat on/offramp — locked 2026-12-13, also in scope for the hackathon
submission**, not deferred to "Phase 2" as originally planned. Real
compliance approval for *live* money is genuinely slow and out of this
session's control, so the hackathon build targets a real, complete,
end-to-end flow against **MoonPay's sandbox/staging mode** (final pick,
locked 2026-12-13 — superseding the earlier "Transak or MoonPay" open
item) rather than live production credentials. Sandbox mode is the full
flow (same API, UI, webhooks) with fake money instead of real money — it
is not a reduced feature, and onramping stays a core, first-class part of
the neobank flow, same tier as Send. Swap to live credentials post-
hackathon once MoonPay's compliance review clears.

**Stablecoins — the backbone, stated explicitly:** **USDC is the primary
settlement currency everywhere** — Send/Split/Leash/Pledge, every
liquidation leg of Arrive, BENJI's own funding/redemption currency, and the
fiat on/offramp settlement currency. **EURC** is the secondary stablecoin
(same Circle/SEP-41 story). **USDT0** (LayerZero-wrapped) is a later
addition, Stellar-mainnet-only.

**Stablecoin landscape per chain — validated 2026-12-13 (sources
conflict ±10-30% by date/methodology; treat as directional, not exact):**
Ethereum ~46% of global stablecoin supply (~$41.6B native USDC alone),
Solana ~$7.45B USDC, Base ~$4.3-5.1B USDC, Arbitrum ~$2.8B USDC, Polygon
~$1.6B USDC, Avalanche smallest of the family (~$1.4B total stablecoin
supply). **USDC.e is NOT a Circle product** — it's a third-party bridged
token with its own contract address per chain, not fungible with native
USDC; the liquidation router and every `ChainAdapter` must target native
USDC contract addresses only, never USDC.e. **USDG** (Paxos, consortium
incl. Robinhood + Kraken) concentrates on X Layer/Robinhood Chain/Solana —
worth a later look as a secondary settlement option specifically on
Robinhood Chain given Robinhood's own stake in it. PYUSD, USDGLO
considered and explicitly left out of MVP scope — PYUSD is shrinking
(~$2.88B, down from ~$4.2B peak) and USDGLO's reported market cap is too
small and too inconsistent across sources (anywhere from ~$535K to ~$1.3M)
to build around. Rinde deliberately uses only **payment-grade, flat-peg
stables** (USDC/EURC), never a yield-bearing/rebasing stablecoin (USDe,
sDAI, USDY, etc.) — mixing a rebasing stable with BENJI's own yield would
make the "1 balance unit = $1 at spend" guarantee incoherent. Yield comes
from BENJI alone, never from the settlement currency.
Sources: [DefiLlama](https://defillama.com/stablecoin/global-dollar),
[CoinLaw](https://coinlaw.io/stablecoin-market-share-by-chain-statistics/),
[Circle — USDC.e vs native](https://www.circle.com/blog/understanding-usdc-on-avalanche-vs.-usdc.e).

**"Rinde Faucet" — proposed testnet-only dev feature (2026-12-13, not yet
built).** A screen where a user picks a chain + stablecoin and gets an
instant small test balance credited into their Rinde wallet, instead of
hunting each chain's own external testnet faucet (Circle's, Solana devnet,
etc.) during a demo. Hard-gated to testnet environments only, never
reachable on mainnet. Implementation: call existing public faucet APIs
where they exist; deploy our own mock ERC-20 test stable where they don't.
**Gap closed, 2026-12-15 — step 5.** The suspicion was right and it is now
checked rather than assumed. BENJI is real: issuer
`GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5`, listed in
Franklin Templeton's own SEP-1 file at
`https://www.franklintempleton.com/.well-known/stellar.toml`, "1 BENJI token
corresponds to 1 share of the fund", anchored to FOBXX. Three things decide
the design:

1. That issuer has `auth_required`, `auth_revocable` and
   `auth_clawback_enabled` set on mainnet. A trustline does nothing until
   Franklin Templeton authorizes it, can be switched off, and the tokens can
   be pulled back. There is no permissionless integration, for us or anyone.
2. BENJI does not exist on testnet. The same public key exists there as an
   empty friendbotted account with no home domain and no asset.
3. 65 different mainnet issuers use the asset code `BENJI`, with home domains
   like `franklintempleton.hqlumens.com`, `goldmansachs.ripplebank.si` and
   `dtcc.trade`. Exactly one is real. The code is therefore never matched on
   its own; the issuer is pinned in source.

So: `rinde-fund`, a testnet stand-in contract with BENJI's mechanics and none
of its substance, deployed and running; and `BenjiFund` in the server, which
implements the same interface and refuses every call with those reasons
written out. Mainnet swaps one for the other and nothing above the interface
changes. FOBXX was paying 3.84% seven-day current yield as of 2026-11-27 per
Franklin Templeton's own fund page, which is the gross rate the stand-in is
configured with; Rinde keeps 84 basis points of it and the screen says so.

**Testnet vs. mainnet — locked 2026-12-13: testnet for the hackathon
submission.** The rules accept either; testnet avoids real-money regulatory
exposure before the custody/compliance review has happened. Turnkey's
MPC/TSS integration is built for real (it's an SDK, not gated by approval);
the fiat partner integration is built for real against its sandbox mode.
Nothing in the MVP is "architecture only" — it's real code against
testnet/sandbox endpoints, not a cut corner.

## 7.5. LOCKED/validated 2026-12-13 — Business model revisited + second productive asset

**Revenue streams — revisited at the user's request, validated rather than
assumed (full table in `PRD.md` §8):**

1. **Yield spread on BENJI** — live at launch, unchanged.
2. **Small spread on the Arrive liquidate-then-bridge conversion** — live at
   launch, unchanged.
3. **Developer/API fees — moved from "later" to "build the metering now,
   revenue ramps post-launch."** Validated, not taken on faith: the REST
   API + MCP server + SDK are already being built as Rinde's dev-tools
   track (`DEV_TOOLS.md`) — adding a usage-metering/API-key-quota layer on
   top of infrastructure we're building anyway is cheap, and it's a real
   Innovation/Market-fit story for judges ("monetizable from day one," not
   "someday"). **Honest caveat:** actual revenue from this line still
   requires third-party developers/agents who trust and integrate with
   Rinde, which won't exist in volume during the hackathon itself — so the
   correct framing is "the billing/metering plumbing ships with the MVP;
   real revenue follows as soon as integrations show up," not "we collect
   real API revenue at launch."
4. **B2B white-label — stays "later," confirmed correct on review.**
   Licensing the custodial wallet + liquidation router to other fintechs
   needs a proven security/audit track record, dedicated multi-tenant
   infra, direct enterprise sales, and a compliance review per client —
   none of which exist at MVP/hackathon stage. Not something to rush.

**Second productive asset alongside BENJI — researched 2026-12-13, not
yet locked (needs the user's pick).** The user asked whether a second
yield-bearing RWA asset is possible for the MVP, for diversification
(not relying on one issuer/fund). Real, validated candidates already live
on Stellar:

- **WisdomTree WTGXX** — a tokenized government money-market fund
  targeting a stable $1 NAV, SEC-registered, ~$1.23B in assets (Sept 2026
  figure). **Closest structural match to BENJI** (same fund
  subscribe/redeem model) — probably the lowest-friction second asset to
  integrate, since the plumbing Wallet Core needs for BENJI mostly
  transfers directly.
- **Ondo USDY** — a Treasury-backed yieldcoin, live on Stellar since Sept
  2025, behaves more like a yield-bearing token than a full fund (simpler
  integration shape than WTGXX/BENJI). **Real caveat: USDY is explicitly
  not offered to US persons** — this would need geo-gating logic in
  onboarding if adopted, it can't just be a drop-in default for everyone.
- **Spiko EUTBL/USTBL/UKTBL** — regulated tokenized money-market funds
  backed by treasury bills + repo, one per currency (EUR/USD/GBP) — a real
  option if/when Rinde wants EUR-denominated yield alongside EURC.
- **Figure YLDS** — SEC-registered yield-bearing dollar product (not a
  fund — SOFR-minus-0.50%, accrued daily), live on Stellar since May 2026.
  Simplest integration shape of the four, but less of an "RWA fund" story
  for judges.

**Recommendation, not a lock:** if a second asset ships in the MVP window,
**WTGXX** is the safer pick — same fund mechanics as BENJI, no US-person
restriction to design around. USDY is the more interesting pick if there's
appetite to diversify *structure*, not just issuer, but needs the
geo-gating built. **Needs the user's explicit decision before Wallet Core
is built around either — not deciding this one unilaterally.**
Sources: [WisdomTree Stellar RWA story](https://www.wisdomtree.com/onchain/insights/blog/rwa-story-stellar),
[Ondo USDY on Stellar](https://stellar.org/press/ondo-finance-launches-usdy-on-stellar),
[Stellar RWA ecosystem overview](https://eco.com/support/en/articles/14982164-stellar-s-tokenized-rwa-ecosystem-wisdomtree-ondo-franklin).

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
  licensed-partner integration** (MoonPay, locked §7) — stays Phase 2, same
  precondition status as mainnet custody
  itself (needs its own compliance review).

## 9.6. Competitive landscape — validated research (2026-12-13, real sources)

Checked properly before claiming any "we're first" framing, per the
standing instruction to validate every research claim, not assert it.

- **Tria** — the closest real competitor. A funded, self-custodial
  multichain wallet (private beta) with a Visa card that spends directly
  from 1,000+ tokens across BTC/ETH/Optimism/Arbitrum/Base/Polygon/BSC/
  Solana/Avalanche/Monad; added Robinhood Chain support Aug 2026
  specifically to spend tokenized stocks via its "BestPath" cross-chain
  routing. **Does not support Stellar.** Self-custodial (not custodial like
  Rinde), and it's swap-then-top-up-card, not a "balance stays invested
  until the instant you spend" thesis.
- **TopNod** — a non-custodial, seedless wallet for tokenized stocks/gold
  **already partnered with Stellar** (NVDA/TSLA exposure via Ondo). Closest
  on-Stellar overlap found — differentiate explicitly: they're
  non-custodial and stock-focused; Rinde is custodial and payments-focused
  (Send/Split/Leash/Pledge) with a productive-balance layer behind it.
- **Prism** (Stellar Community Fund submission) — deposit USDC from an EVM
  wallet, receive it on Stellar in one signed transaction, redeem tokenized
  sovereign bonds, withdraw to either chain. **Real prior art for the exact
  bridge-in-to-RWA mechanic Rinde's Arrive flow uses.**
- **Tokeshare** (also SCF) — bridges USDC from Ethereum/Polygon via CCTP
  into Stellar, trades RWA on Soroswap/Aquarius. Different niche (RWA
  trading, not consumer spend), same bridge pattern.
- **What's actually validated as white space:** no one combines (a) a
  custodial multichain wallet, (b) the liquidation-bridge Arrive mechanic,
  (c) a BENJI-backed productive balance that auto-redeems at spend, and
  (d) FLOAT-style Send/Split/Leash/Pledge, on Stellar, in one app. The
  *pieces* have prior art individually (above); the *combination*, and
  specifically "spend directly from a tokenized money-market fund with zero
  manual redeem step," does not appear to exist anywhere found — BENJI's
  own retail app is buy-and-hold only, and Stellar's existing card-spend
  products (Amulets/WisdomTree) settle in plain USDC, not a yield-bearing
  position. **State it this way to judges/investors — not "nobody else
  does any of this," but "nobody combines it this way, and the spend-from-
  yield mechanic specifically doesn't exist yet anywhere found."**
- Sources: [Tria/Robinhood Chain](https://cryptobriefing.com/tria-adds-robinhood-chain-support-bringing-tokenized-assets-into-everyday-spending/),
  [Tria chains](https://help.tria.so/en/articles/13513481-what-are-tria-cards),
  [Stellar+TopNod](https://www.kucoin.com/news/articles/stellar-and-topnod-join-forces-driving-the-future-of-on-chain-real-world-assets),
  [Prism](https://communityfund.stellar.org/submissions/recpWygA3kmg3NsZx),
  [Tokeshare](https://communityfund.stellar.org/submissions/recFXz7DtcwZ9JzFJ),
  [BENJI on Stellar](https://www.allium.so/reports/franklin-templeton-on-stellar-onchain-analysis),
  [Robinhood Chain mainnet](https://www.theblock.co/post/406918/robinhood-chain-goes-live-mainnet-alongside-24-7-tokenized-stocks-lighter-perps-planned-crypto-agentic-trading).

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

- [x] User to review `internal/` docs created 2026-12-13 — reviewed, follow-up
      decisions locked (§9.5, §9.6, and updates to §6/§7 above).
- [x] Custody architecture decided: **Turnkey (MPC/TSS), in scope for the
      hackathon MVP itself** — not deferred (§6).
- [x] Testnet vs. mainnet decided: **testnet for hackathon submission** (§7).
- [x] Validated competitor research done (§9.6) — Tria, TopNod, Prism,
      Tokeshare all real, sourced; genuine white space identified narrowly
      (the spend-from-yield mechanic + the specific combination, not "no one
      does anything like this").
- [ ] Scaffold Stellar / Soroban project skeleton (not started yet — this is
      the next concrete coding milestone once docs are approved).
- [ ] Multi-chain liquidation router scoping detail (chain-by-chain DEX
      aggregator choice, bridge choice per corridor, now across Solana + the
      full EVM family in §6) — see `PLAN.md` §Phase 2.
- [x] Fiat on/offramp partner picked: **MoonPay** (sandbox mode for
      hackathon) — locked 2026-12-13.
- [x] EVM chain rollout order finalized by validated real traffic data —
      see §6 above.
- [ ] Re-check DoraHacks "Builds" tab after 2026-12-14 for real competing
      submissions.
- [ ] Watch gloam.trade, Tria, and TopNod for any pivot toward this lane
      (Gloam = payment *privacy*, Tria = not on Stellar, TopNod = non-
      custodial/stock-only — all confirmed non-overlapping as of 2026-12-13,
      re-check periodically since this is a live space).
