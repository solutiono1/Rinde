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
