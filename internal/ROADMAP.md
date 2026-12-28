# Rinde — Roadmap / TODO

Status: **Draft v1 — 2026-12-13.** Actionable checklist derived from
`PLAN.md`. Keep this file current as the single "what's actually done vs
not" tracker — update it at the end of every work session, not just at
milestones, so a new agent picking this up (see `HANDOFF.md`) never has to
guess state from chat history.

Legend: `[ ]` not started · `[~]` in progress · `[x]` done

## Now / Phase 0 — Prep

- [x] Lock product/architecture/custody decisions (`CONTEXT.md`)
- [x] Create GitHub repo `solutiono1/rinde`
- [x] Attach repo to session, set git identity, create `/internal` docs
      (this batch: CONTEXT, PRD, ARCHITECTURE, UX, SECURITY, PLAN, ROADMAP,
      DEV_TOOLS, HANDOFF, root AGENTS.md/CLAUDE.md/README.md)
- [ ] User review + approval of this PR
- [ ] Decide KMS provider (AWS KMS / GCP KMS / Vault)
- [ ] Decide first Arrive corridor confirmed as Solana (recommended, not
      yet explicitly re-confirmed by user after this doc batch)
- [ ] Register a Google Cloud OAuth client (needs a real domain for
      redirect URIs — blocks Google sign-in work)
- [ ] Pick + set up an email provider (Resend/Postmark/SendGrid) with a
      verified sending domain
- [ ] Pick a managed Postgres provider (Supabase/Neon) and a Cloudflare
      account for hosting
- [x] Scaffold Stellar project skeleton on a new feature branch, deployed
      to testnet with nothing but the default example running —
      **done 2026-12-13**, [PR #3](https://github.com/solutiono1/Rinde/pull/3).
      `guess-the-number` (`CCF4TG4HCC74EFKB2IVKWLDYUZ6IJDBKZ3QUYLJ5A4PU6WRXIKFNTKKS`)
      and `fungible-allowlist` (`CBDOBFP4OE4WKKWNA3DUDSY3VOVRNKYOJZHMYQJB4DUX4UTFOOBI3M3V`)
      live on Stellar testnet, verifiable on stellar.expert. Monorepo lives
      at `/app` (contracts/, app-lib/ typed clients, app/app React
      frontend). Stock example only — no Rinde-specific code yet.
- [x] Frontend UX-flow pass (Landing, Onboarding, Home) — **done
      2026-12-13**, on `claude/frontend-ux-flow`. Built ahead of Wallet
      Core per explicit instruction, using a client-side `MockAccountProvider`
      (renamed `AccountProvider` on 2026-12-22, once it was neither)
      standing in for real auth/session state — no backend calls, nothing
      wired to Wallet Core or Soroban yet. Covers Landing, the 5-step
      onboarding flow (signup → handle → PIN/biometric → ready → fund), and
      Home in both empty and funded states. Smoke-tested end to end with a
      headless browser; zero console errors. This satisfies the UX/visual
      half of Phase 1's "Screens: Landing, Onboarding, Home" line below —
      that line stays unchecked until these screens are rewired to real
      Wallet Core + contract calls. Send/Leash/Pledge/Split screens and the
      Arrive flow are still fully unbuilt (UX.md §12 priorities 2–3).

## Phase 1 — Wallet Core + Soroban core modes

- [ ] `ChainAdapter` interface defined in code
- [ ] `StellarAdapter`: key generation/signing via **Turnkey (MPC/TSS)**
      (`SECURITY.md` §2.1), address derivation, balance read, transfer
      build/sign/broadcast — KMS envelope encryption is the fallback only
- [ ] `StellarAdapter`: ML-DSA post-quantum signature support
      (`SECURITY.md` §2.4) — **in scope for the hackathon submission**
- [ ] Auth: Google OAuth + email/password via Auth.js (NextAuth v5),
      self-issued session cookie (`SECURITY.md` §5)
- [ ] Wallet PIN/biometric setup flow (WebAuthn + Argon2id PIN fallback),
      wired as a hard precondition on Wallet Core's sign call (`SECURITY.md`
      §2.3) — not just a UI confirm dialog
- [ ] Account creation flow wired to Wallet Core (no seed phrase shown)
- [ ] `rinde-send` contract + muxed sub-address resolution
- [ ] `rinde-leash` contract wrapping `stellar token approve`
- [ ] `rinde-pledge` escrow contract (witness/deadline/keeper-slash)
- [ ] `rinde-split` mechanism (off-chain record + Send calls, per `PLAN.md`
      §Phase 1.5 recommendation — confirm this doesn't need its own contract
      before building one)
- [ ] Indexer: `queryEvents` polling job → read-cache tables
- [ ] Screens: Landing, Onboarding (signup → handle → funded/skippable),
      Home (empty + funded state), Send, Leash, Pledge, Split
- [ ] Every screen above wired to real testnet contract calls, zero mocked
      balances/activity

## Phase 2 — Liquidation / arrival router + symmetric offramp + fiat

- [ ] `SolanaAdapter`: deposit address derivation, incoming-transfer watch
- [ ] DEX aggregator integration on Solana with slippage limit
- [ ] Circle CCTP Solana→Stellar bridge call
- [ ] `arrival_jobs` state machine (idempotent/resumable) + its Postgres
      table
- [ ] Auto-route arrived funds into `rinde-productive-balance`
- [ ] Arrival tracker screen with real status states
- [ ] End-to-end test: real testnet Solana transfer → arrives as spendable
      Stellar balance
- [ ] `EVMAdapter` chain-by-chain rollout on the same codebase, order
      finalized 2026-12-13 by validated real traffic: Robinhood Chain
      first (highest tokenized-stock traffic), then Ethereum, Base,
      Arbitrum, Polygon, Avalanche
- [ ] End-to-end test per EVM chain added
- [ ] Symmetric offramp: Stellar → source chain, reusing each adapter's
      transfer path
- [ ] Fiat on/offramp: **MoonPay** integration (locked 2026-12-13) against
      sandbox/staging credentials, full flow both directions
- [ ] End-to-end test: fiat sandbox → Rinde balance → BENJI, and reverse
- [ ] (New, testnet-only dev tool) **Rinde Faucet:** pick a chain +
      stablecoin, get an instant test balance — removes dependency on
      external per-chain testnet faucets during demos; needs a mock
      BENJI-equivalent contract too since BENJI has no public testnet

## Phase 3 — Productive balance

- [ ] `rinde-productive-balance` contract: auto-route idle credits into
      BENJI
- [ ] Instant-redeem-at-spend logic (redeem exactly what a spend needs)
- [ ] Home screen "yielding" indicator reflects real BENJI position, not a
      static label
- [ ] `productive_balance_snapshots` table populated on a schedule, feeding
      the "% balance held productively" metric (`PRD.md` §7)
- [ ] (Fast-follow, explicitly not MVP-blocking) borrow-against-asset spend
      path design doc

## Phase 3.5 — The last 52 hours, locked 2026-12-27

Written against the Full Orbit rules as published, not as remembered. Scoring is
Working product 30, Innovation 25, Market fit 25, Code quality 20. Two lines in
those rules set the order of everything below: "judges will clone and run your
project", and "anything the judges can't confirm counts as not done". Working
product is also the tie-breaker, so nothing new may put what already runs at
risk. Each slice lands on its own branch, with tests, and merges only when green.

**Tier 0, before any new code.**

- [x] `main` fast-forwarded to carry the whole product. It had been 40 commits
      behind, with no "How to run" section and the old leash and fund addresses.
- [ ] **Default branch set to `main`.** Owner-only: repository settings writes
      are refused through the session proxy. Until this is done `git clone`
      serves `claude/internal-docs-plan`, which holds four files and no code, so
      Working product scores zero however good the tree is. This is the single
      highest-value action in the whole project.
- [ ] BUIDL submitted on DoraHacks. Owner-only. An unsubmitted project scores
      nothing.

**Tier 1, the share.** Done, 2026-12-27. `ARCHITECTURE.md` §4.7.

- [x] Asset issued on testnet, issuer locked, two-sided book seeded
- [x] Atomic liquidation proved on-chain before any server code was written
- [x] `GET /v1/stocks`, `POST /v1/stocks/buy`, `POST /v1/stocks/spend`
- [x] `/shares`, with the disclosure carried from the API
- [x] Nine tests on the ceiling arithmetic; 382 passing overall

**Tier 2, privacy.** Contracts in, client not. `ARCHITECTURE.md` §4.8.

- [x] OpenZeppelin's audited confidential token suite built from source and
      deployed to testnet, wrapped around `RAAPL` so the thing protected is the
      holding the product is about: verifier with all seven verification keys
      registered, auditor registry, factory, allowlist policy, token. Config read
      back off chain rather than taken from the deploy output.
- [ ] A proving client. `register`, `deposit` and `confidential_transfer` each
      need an UltraHonk witness and proof built off chain with a keccak
      transcript. The SDK is TypeScript and exists, and it brings `bb.js`,
      Grumpkin and Poseidon2 into the browser with seconds of proving on the
      holder's machine. Until that lands no balance has been made private, and
      the README says exactly that.
- [ ] Before this is more than a demonstration: replace the example auditor key.
      Its secret is the number `1`, so anyone can decrypt every auditor
      ciphertext under it.

**Corrected, 2026-12-27.** An earlier version of this plan had muxed addresses as
the privacy step, reasoning that a fresh address per payment would stop a sender
linking a person's payments. That is wrong. An M-address encodes the underlying
G-address and any SDK will decode it, so the sender already holds the base
account. Muxed addresses are for deposit accounting. Do not revive that idea as
privacy work.

**Tier 3, the gaps that cost points.**

- [ ] One CCTP transfer carried end to end, so cross-chain arrival stops being
      code-only. **Blocked on faucet funds, not on code.** It needs a Rinde
      account's Base Sepolia door topped up with testnet ETH for gas and
      testnet USDC from Circle's faucet, both of which want a human behind a
      captcha. Once an address holds them the rest is already written and the
      watcher picks it up.
- [x] The deploy itself, 2026-12-27. `/v1/stocks` answers on the API, the
      share page is in the live bundle, and Google sign-in redirects to
      accounts.google.com with the right callback. Checked against the
      deployment rather than assumed.
- [x] Owner-only keys: MoonPay sandbox, Resend, Google, all three set on Fly
      on 2026-12-27, so cashing out, sign-in email and Google sign-in are live
      rather than written
- [x] Turnkey built for real against their SDK, and the custody routing bug
      fixed with it. See SECURITY.md 2.1a. Unproven on the wire: no Turnkey
      account exists yet
- [x] CI, so the test counts are a thing a judge reads rather than believes

**Checked on 2026-12-27, and two earlier notes in this file were wrong.**

- The run instructions did not work. `npx vitest run` died on ECONNREFUSED
  because vitest does not read `.env`, and making it read `.env` is worse: the
  deployed origins in that file fail 51 request tests with 403s. There was also
  no step creating the database the migrations run against, and the health check
  named `/health` when the route is `/v1/health`. All four now say what was
  actually run: `34ae70a`.
- `app/scaffold.yml` is **not** stale. An earlier note here claimed its
  `clients-dir` pointed at a removed directory. It does not: `app-lib/clients`
  exists, is gitignored exactly as the file says, and holds only scaffold's own
  example bindings, which are therefore not in the repository at all.
- The four workflows under `app/.github/workflows/` **are** tracked, which an
  earlier note denied. They never run: GitHub only executes workflows in the
  repository root `.github/workflows`, which does not exist here, and the repo
  has had zero workflow runs. They are inert residue, not broken CI, so no judge
  sees a failing check.
- One consequence worth a decision rather than a silent fix: with no CI, nothing
  on the repository page shows the tests passing, and the rules say what judges
  cannot confirm counts as not done. A workflow would need a Postgres service
  container to run the 382, and a red check two days out is worse than none, so
  this is deliberately left to the owner.

**Money reads as money, 2026-12-28.**

Balances lead with a currency figure and carry the asset underneath. The
currency is a column on `accounts`, so the choice follows a person to a new
device rather than living in one browser. 23 currencies, weighted to the
markets this is built for: naira, cedi, Kenyan and Ugandan shilling, rand,
peso, rupee, taka.

Reflector was the first choice, being on chain and SEP-40, and it was
dropped on evidence: its testnet contract ids are not published anywhere
readable, and an address guessed at is an address that cannot be accounted
for. CoinGecko is read server side, cached once for every caller, and named
in the settings line. No price means no figure, never a zero and never a
guess.

The mobile navigation was rebuilt in the same pass. Nine destinations in a
sideways scrolling bar became four and a More sheet.

**What is left, in the order it is worth doing, 2026-12-28 06:00 UTC.**

Roughly 38 hours to the deadline.

1. **Submit the BUIDL on DoraHacks.** Owner only, and the single thing that
   can cost everything: rule 4.1 means an unsubmitted project scores nothing
   however good it is. Everything below is worth less than this.
2. **The demo video.** Owner only, optional in the rules, and the cheapest way
   to make the 30 working-product points confirmable. Two minutes: borrow to
   spend, then sell the share to pay someone.
3. **Make the Fly deploy actually carry the new code.** Checked at 05:50 UTC
   on 2026-12-28, after a deploy was reported done: `/v1/prices` answers 404
   and `/v1/health` is still missing the `email` and `offramp` fields added
   in `54984d6`, which is several commits old. The most likely cause is that
   `fly deploy` ships the working copy on the machine it runs on, and that
   clone is behind `main`. A `git pull` in the deploy clone first, then
   deploy from `server/`, where the only `fly.toml` lives. Until this lands
   the live app shows balances in XLM with the currency picker disabled,
   because the route behind both is not there.
4. **CCTP end to end**, if the faucets cooperate. The last claim in the README
   that is code rather than a hash.
5. **A final README pass** against the tree, the morning of the deadline.

Deliberately not attempted, and each says why in its own section: the
confidential-token proving client, a real tokenized security, mainnet, the
card, and passkeys.

**Tier 4, let the judges confirm it.**

- [ ] Demo video of the borrow-to-spend moment and the share sale. Optional in
      the rules, and the cheapest way to make 30 points confirmable
- [ ] Final README pass so every claim matches the tree at the deadline

**Not promised, and left in "not built":** the card, bank transfer in, mainnet,
and a real tokenized security.

## Phase 4 — Submission polish

- [ ] README: what it does, who it's for, how to run, real contract
      IDs/tx hashes
- [ ] Honest "Limitations" section (unaudited, which EVM chains are live
      vs still rolling out, testnet only, fiat on/offramp on sandbox
      credentials not live money, borrow-against-asset not shipped)
- [ ] AGENTS.md run instructions kept in sync with actual setup steps
- [ ] Final testnet deploy freeze; every README claim independently
      verified on-chain before submitting
- [ ] (Optional) demo video
- [ ] Submit on DoraHacks before 2026-12-29 21:00 UTC

## Phase 5 — Post-hackathon / business continuation

- [ ] Replace the testnet share with a real tokenized asset: a permissioned
      issuer to authorize each trustline, an oracle median rather than our own
      book for the price, a market-hours guardrail, and a lending market that
      takes it as collateral so the asset can be borrowed against instead of
      sold. `ARCHITECTURE.md` §4.7 lists what each of those breaks.
- [ ] Mainnet readiness: swap MoonPay sandbox for live
      credentials, legal review of custodial + fiat-partner exposure,
      conservative launch caps
- [ ] Developer/Agent portal: usage dashboard, webhook reliability, SDK
      publish to npm (`DEV_TOOLS.md`)
- [ ] Re-check DoraHacks Builds tab + Gloam/Tria/TopNod competitive posture
      (`CONTEXT.md` §9.6)
- [ ] Stellar Community Fund / SDF grant application

## Dev tooling track (runs alongside the phases above, see `DEV_TOOLS.md`)

- [ ] Public REST API v0 (read balance, create Send/Leash, webhook
      subscription) — minimal surface for hackathon, not full dashboard
- [ ] Rinde MCP server v0 (agent tools: check_balance, send_payment,
      create_leash) — ties directly into the hackathon's "AI Agents" tag
      and is a real Innovation-score lever, not just nice-to-have
- [ ] TS SDK wrapping the REST API (mirrors FLOAT's own developer-facing
      pattern)
- [ ] CLI — explicitly deprioritized vs API/MCP unless time allows
      (`DEV_TOOLS.md` §4)
