# Rinde — Architecture

Status: **Draft v1 — 2026-12-13.** Read `CONTEXT.md` and `PRD.md` first.

## 1. System overview

```
                         ┌─────────────────────────────┐
                         │          Rinde App           │
                         │   (web + mobile-web, later    │
                         │    native) — Next.js/React    │
                         └───────────────┬───────────────┘
                                         │ HTTPS / tRPC (auth'd) + REST (webhooks)
                         ┌───────────────▼───────────────┐
                         │          Rinde API            │
                         │   (Node/TS, Cloudflare Workers │
                         │    or equivalent edge runtime) │
                         └──────┬───────────────┬─────────┘
                                │               │
                 ┌──────────────▼───┐   ┌───────▼────────────┐
                 │   Wallet Core     │   │   Ledger / Indexer   │
                 │ (custody, signing,│   │ (reads chain state,  │
                 │  ChainAdapters)   │   │  never the source of │
                 └──────┬────────────┘   │  truth for balances) │
                        │                └───────┬──────────────┘
         ┌──────────────┼──────────────┐          │
         ▼              ▼              ▼          ▼
   StellarAdapter  SolanaAdapter  EVMAdapter   Postgres (read-cache:
   (MVP, primary)  (Arrive flow)  (Arrive flow,  handles, split records,
                                   Robinhood Chain) notif prefs, safety/
                                                    activity history)
         │              │              │
         ▼              ▼              ▼
   Soroban contracts  DEX aggregator  DEX aggregator
   (Send/Split/Leash/   + CCTP/bridge   + CCTP/bridge
    Pledge, escrow)     → Stellar       → Stellar
         │
         ▼
   BENJI position (productive balance)
```

**The chain is always the source of truth for money.** Postgres is a
read-cache for UX speed and social/product data only — handles, split
records, notification preferences, activity feed, safety/audit history. A
failed on-chain call writes no row. Settlement is corroborated via Stellar RPC
`queryEvents`, never trusted from the DB alone. This is the same discipline
FLOAT uses and it carries over unchanged (see `CONTEXT.md` §5).

## 2. Wallet Core — the custodial multichain wallet

This is the component that makes Rinde different from a typical "connect your
wallet" dApp. See `SECURITY.md` for the full key-management threat model —
this section covers the shape of the system.

### 2.1 `ChainAdapter` interface

A chain-agnostic interface every supported chain implements:

```ts
interface ChainAdapter {
  chainId: string;                     // "stellar", "solana", "arbitrum", ...
  deriveAddress(accountId: string): Promise<string>;
  getBalance(address: string, asset: Asset): Promise<bigint>;
  buildTransfer(params: TransferParams): Promise<UnsignedTx>;
  sign(unsignedTx: UnsignedTx, keyRef: KeyRef): Promise<SignedTx>;
  broadcast(signedTx: SignedTx): Promise<TxResult>;
  subscribeToIncoming(address: string, cb: (tx: IncomingTx) => void): Unsubscribe;
}
```

- **`StellarAdapter`** ships first (MVP). Wraps Soroban contract calls
  (Send/Split/Leash/Pledge, escrow), muxed-address generation per user,
  `token approve` calls, and BENJI position management.
- **`SolanaAdapter`** ships for the Arrive flow (liquidation router source
  chain #1 — see `PLAN.md` Phase 2 for why Solana goes first).
- **`EVMAdapter`** (parameterized by chain: Arbitrum, Robinhood Chain) ships
  next for the Arrive flow's second corridor.
- Each adapter owns its own signature scheme concerns (ed25519 for Stellar/
  Solana, secp256k1 for EVM) behind the same `sign()` call — the Wallet Core
  above the adapter layer never needs to know which curve is in play.

### 2.2 Accounts, not wallets, as the user-facing unit

A Rinde **account** (one user) owns one logical multichain wallet: one
underlying key-management record, N derived chain addresses (one per
supported `ChainAdapter`). The user never sees "Stellar address" vs. "Solana
address" as separate wallets to manage — Rinde presents one balance, one
account, with chain detail available but not required (same abstraction
FLOAT already proved works: "chain-abstracted social money").

### 2.3 Key management (summary — full detail in `SECURITY.md`)

- **MVP (hackathon + early v1):** envelope encryption. Each account's signing
  key material is generated server-side, encrypted with a per-account data
  key, which is itself encrypted ("wrapped") by a master key held in a cloud
  KMS (AWS KMS / GCP KMS / HashiCorp Vault — pick one, not multiple, for
  MVP). Raw key material is never persisted unencrypted and only exists
  unwrapped in memory for the duration of a signing operation.
- **Production roadmap:** move to MPC/TSS (threshold signatures) so no
  single process ever reconstructs a full private key — either self-built or
  via a wallet-infrastructure provider (Turnkey, Fireblocks, Privy, Dfns are
  the real options in this space). **This is a recommendation, not yet
  confirmed by the user — flagged as an open item in `CONTEXT.md` §6 and
  `SECURITY.md`.**
- Testnet keys and mainnet keys are never in the same KMS key ring/project —
  hard separation so a testnet bug can't touch real custody.

## 3. Soroban contracts (Stellar side)

| Contract | Purpose | FLOAT equivalent |
|---|---|---|
| `rinde-send` | Payment by handle; muxed sub-address resolution | Send mode |
| `rinde-split` | Group tab record; per-member settle call | Split mode |
| `rinde-leash` | Wraps `token approve` with app-level metadata (merchant/purpose, revoke) | `LeashManager` |
| `rinde-pledge` | Escrow + witness resolution + permissionless keeper slash after grace period | `PledgeVault` |
| `rinde-productive-balance` | Routes idle balance into BENJI; exposes redeem-at-spend | *(new — no FLOAT equivalent)* |
| `rinde-arrival-receiver` *(if needed on-chain, else off-chain router only)* | Receives bridged funds, credits account, triggers productive-balance routing | *(new)* |

Every state-changing function emits a named event (same FLOAT discipline).
Every regression gets a test named after what it prevents. No mocks in
integration tests — testnet calls are real testnet calls.

## 4. The liquidation / arrival router (cross-chain "Arrive" flow)

1. User is shown a **deposit address per source chain** (Solana, Arbitrum/
   Robinhood Chain) — generated via the relevant `ChainAdapter`, scoped to
   their Rinde account (one deposit address per account per chain, not a
   shared pool address, so inbound funds are attributable without the user
   doing anything extra).
2. Router watches that address (adapter's `subscribeToIncoming`). On
   detecting an inbound transfer:
   a. If it's already a stablecoin, skip straight to (c).
   b. If it's a tokenized stock/other asset, **liquidate via a DEX
      aggregator on the source chain** into a stablecoin on that chain.
   c. **Bridge the stablecoin to Stellar** — Circle CCTP for Solana/Ethereum
      corridors (confirmed testnet-live), Axelar/LayerZero as fallback/
      alternate corridors.
   d. Credit the user's Rinde account on Stellar, route the credited amount
      into the productive-balance contract (BENJI) automatically.
3. The user sees: "funds arrived," a receipt, and their new productive
   balance. They never see a bridge UI, a gas prompt, or a "confirm on two
   chains" step — invisible porting, per the original product thesis.

**Failure handling (must be designed up front, not bolted on):** every step
above must be idempotent and resumable — if liquidation succeeds but the
bridge call fails, the router must be able to retry the bridge leg without
re-liquidating; this needs a persisted state machine per inbound transfer
(table: `arrival_jobs`, status enum, not just a log line). Detailed in
`PLAN.md` Phase 2.

## 5. Data model (Postgres — read-cache only, never source of truth for money)

Key tables (not exhaustive — refine during build):

- `accounts` — user, handle, created_at, KYC-lite status if any.
- `wallet_keys` — per-account per-chain key references (KMS key IDs/aliases,
  never raw key material).
- `chain_addresses` — per-account per-chain derived address.
- `activity` — indexed view of on-chain events for fast UI (reconciled via
  `queryEvents`, not authoritative).
- `splits`, `split_members` — group tab records.
- `leashes` — app-level metadata over on-chain `token approve` grants
  (merchant/purpose label, revoked flag mirrors on-chain state).
- `pledges` — app-level metadata over on-chain escrow (witness, deadline,
  status mirrors on-chain state).
- `arrival_jobs` — state machine for the liquidation/bridge router (see §4).
- `productive_balance_snapshots` — point-in-time BENJI position size per
  account, for the "% of balance held productively" success metric (see
  `PRD.md` §7).

## 6. Stack (proposed — confirm before scaffolding)

- **Frontend:** Next.js + React, same framework family as FLOAT (consistency
  for the user's own future maintenance, and a framework the user already
  knows).
- **API:** Node/TypeScript, edge runtime (Cloudflare Workers, matching
  FLOAT's own API choice) — tRPC for authenticated app routes, REST for
  webhooks/public API/MCP server surface (see `DEV_TOOLS.md`).
- **Contracts:** Rust / Soroban SDK 30.0.0, Stellar CLI 30.0.1, targeting
  Protocol 30 "Bell."
- **Scaffold:** Scaffold Stellar (contracts + typed TS clients + React
  frontend in one project) as the starting skeleton — not started yet, see
  `PLAN.md` Phase 1.
- **DB:** Postgres with Row-Level Security (matches FLOAT's approach).
- **Indexer:** poll Stellar RPC `queryEvents` on an interval (start simple —
  a scheduled job/cron; FLOAT's Durable-Object-per-~10s pattern is the
  reference if a push-style indexer is needed later).
- **Custody/KMS:** one cloud KMS provider for MVP (pick AWS KMS or GCP KMS —
  decide based on where the rest of the infra lives; default recommendation:
  whichever the hosting choice makes native, to avoid a second cloud
  relationship for MVP).

## 6.5 Auth/session layer (locked — 2026-12-13)

Sits in front of the API in §1's diagram: Google OAuth + email/password,
both converging to one self-issued session cookie (Auth.js/NextAuth v5
recommended — edge-runtime compatible, ships both providers). Full detail,
including why the session cookie is a separate concern from the PIN/
biometric signing gate, lives in `SECURITY.md` §5 and §2.3 — don't duplicate
it here, just note it's a real component of the system, not an
afterthought.

## 6.6 External integrations (what we actually depend on)

| Category | Provider (MVP pick) |
|---|---|
| Custody KMS | AWS KMS or GCP KMS |
| Productive asset | BENJI (Franklin Templeton, Stellar) |
| Price oracles | Reflector + RedStone (SEP-40) |
| DEX aggregator — Solana | Jupiter |
| DEX aggregator — EVM | 1inch / 0x / Odos |
| Bridge | Circle CCTP (primary), Axelar/LayerZero (fallback) |
| Stellar RPC | A Soroban RPC provider |
| Auth — Google | Google Cloud OAuth client |
| Email | Resend / Postmark / SendGrid |
| WebAuthn/biometric | SimpleWebAuthn (library) |
| Hosting/edge | Cloudflare Workers |
| DB | Supabase or Neon (managed Postgres) |
| Monitoring | Sentry or similar |

Deliberately not needed for MVP: a fiat on/offramp partner (MoonPay/Transak
or a SEP-24 anchor — Phase 2, see `PRD.md` §5), an MPC/TSS wallet-infra
provider (Turnkey/Fireblocks/Privy/Dfns — production custody upgrade, see
`SECURITY.md` §2.2), Gloam (only if private-balance demand materializes —
see `CONTEXT.md` §9.5).

## 7. Open architecture decisions (flag, don't silently decide)

- [ ] Final KMS provider choice (AWS vs GCP vs Vault) — depends on hosting.
- [ ] Whether `rinde-arrival-receiver` needs to be its own on-chain contract
      or whether crediting happens purely in the off-chain router + existing
      `rinde-productive-balance` contract call. Lean toward the latter for
      MVP simplicity — fewer contracts to audit-review.
- [ ] Borrow-against-asset spend path's contract design (fast-follow, not
      MVP — don't block MVP build on designing this now).
- [ ] Whether a symmetric crypto-outbound offramp (Stellar → another chain)
      is in scope alongside the inbound Arrive flow — not yet decided, see
      `CONTEXT.md` §9.5.
