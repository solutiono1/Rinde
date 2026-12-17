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
- **`EVMAdapter`** — one codebase, parameterized by chain config (RPC URL,
  chain ID, token addresses) — covers the full EVM family locked
  2026-12-13: **Arbitrum, Robinhood Chain, Ethereum mainnet, Base, Polygon,
  Avalanche.** Rollout order finalized 2026-12-13 by validated real-world
  traffic, not narrative fit: **Robinhood Chain first within this family**
  (highest-traffic chain specifically for tokenized stocks — the exact
  Arrive use case, even though its general stablecoin liquidity is still
  young post-mainnet), then **Ethereum** (largest by both stablecoin supply
  and RWA value by far), then **Base**, then **Arbitrum**, then **Polygon**
  (notably hosts BENJI itself despite a smaller raw USDC figure), then
  **Avalanche** last (smallest stablecoin supply of the family). Each
  chain after the first is config + testing once the pattern works, not
  new adapter engineering — see `PLAN.md` Phase 2.
- **Offramp is symmetric** — each adapter's `buildTransfer`/`sign`/
  `broadcast` path also serves Stellar → source-chain withdrawals, not just
  inbound Arrive. In scope for the hackathon submission (`CONTEXT.md` §7).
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

**Locked 2026-12-13: MPC/TSS via Turnkey ships with the hackathon MVP
itself** — this is a real SDK integration, not gated by a slow approval
process, so it's buildable inside the submission window. No single process
ever reconstructs a full private key; a transaction is co-signed across
independent key shares Turnkey manages. KMS envelope encryption (generate
key material server-side, encrypt with a per-account data key, wrap that
key with a cloud KMS master key) stays documented in `SECURITY.md` §2.1 as
the fallback/simpler path if the Turnkey integration hits a wall, not the
primary plan. Every signing operation is still gated by the PIN/biometric
check (`SECURITY.md` §2.3) regardless of which backend is in use. Testnet
and mainnet credentials/orgs are never shared — hard separation so a
testnet bug can't touch real custody.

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

### 3.1 Built and deployed, 2026-12-15 — step 4

Four contracts in `app/contracts/`, 53 unit tests, each named after what it
stops happening. Deployed to Stellar testnet and read back from the ledger by
`/debug`, which asks each address for its own instance entry rather than
printing a list somebody typed.

| Contract | Testnet id | Note |
|---|---|---|
| `rinde-account` | `CBFLFY4DOSXNS2HBM2M2K54NEJQDK255USTWUS4K5ZDFVU5APMWZRW7O` | code hash `2f0188b277f67832314e40a414308f1af919e0a9bd75d22ef1982d9511ede958`; one instance per person, this is the first |
| `rinde-leash` | `CDQKKYMASVFBVWO44DT7BJEASD5YMXRS53CJ46MOPZLEFMDFDNGI52AS` | |
| `rinde-pledge` | `CAYSDT54HGL4LWOVECQ2HT2TANCWUDXJDRRCSVL5EN7OUYNHHUJP3UNK` | |
| `rinde-split` | `CBBN64WD22RFQZD77EMLLMJQFMV7HO4U4Z5JG6M5A34GDPMRPQFVDYMJ` | |
| `rinde-fund` | `CDCT33FTZ6L4LRUEHG6MAKNCPQSDTJ4TQQO6CQ4SX4WUEUHYPH6SMEXR` | added in step 5; a testnet stand-in for BENJI, never deployed to mainnet |

**`rinde-account`** is a Soroban custom account, which is why an address can
outlive the keys behind it. Owner keys never expire; session keys do, and
`__check_auth` refuses a session key for `add_signer`, `remove_signer` and
`set_threshold`, whatever its weight. Recovery is add the new key, remove the
old, address unchanged. A removal that would leave nobody able to reach the
threshold is refused.

**`rinde-leash`** is the token's own allowance with rules in front of it. The
cap is set as the token allowance too, so even a bug in this contract cannot
spend past it, and the money never leaves the owner's account until a spend.
Revoke sets the allowance to zero in the same call.

**`rinde-pledge`** holds the money, refuses to resolve before the deadline
(not even for the owner), and opens to a permissionless keeper call after the
deadline plus three days. The keeper call is open to everybody on purpose: a
pledge whose outcome needed Rinde to run a job would stop working the day
Rinde stops running jobs.

**`rinde-split`** never holds anything. A settle moves money straight from the
person who owes to the person who paid, so there is no half-collected state
with funds stuck in the middle.

**Proven on testnet, 2026-12-15**, not asserted:

- Split: a 1 XLM share settled, `SharePaid` and `Closed` events, and the
  payer's balance moved 9985.8449827 to 9986.8449827.
- Leash: 0.5 XLM spent against a 2 XLM cap; a 2.5 XLM spend refused with
  `#6 OverCap`; revoked; the next spend refused with `#4 Revoked`.
- Pledge: 3 XLM locked, resolve before the deadline refused with `#7 TooEarly`,
  the witness released it after the deadline, a second resolve refused with
  `#6 AlreadySettled`.
- Account: `signers` and `threshold` read back off the deployed instance.

The screens were pointed at these three on 2026-12-17; section 4.6 has what
that took and what it proved.

### 3.2 The productive balance, 2026-12-15 — step 5

The locked product decision was: money goes to work by itself, there is no
invest button, and the instant somebody spends, exactly the amount being spent
is redeemed and the rest keeps earning. All three are now true on testnet and
proved on the ledger.

**Why there is a fifth contract at all.** BENJI cannot be integrated yet, and
that is a fact about Franklin Templeton's issuer rather than an opinion.
CONTEXT.md carries the three findings and the sources. Short version: the
issuer sets `auth_required`, `auth_revocable` and `auth_clawback_enabled`, so
no trustline works without their authorization; BENJI is not on testnet; and
65 mainnet issuers use the code `BENJI`, so the issuer is pinned in source and
the code is never matched on its own.

**`rinde-fund`** is the stand-in: stable share price, one share per unit in,
yield accrued by the second as new shares, paid out of a pot the admin topped
up. Those are BENJI's mechanics with none of its substance, and the contract
says so in its own header. 16 tests. It is configured at 384 basis points
gross with an 84 point Rinde spread, which is FOBXX's 3.84% seven-day yield of
2026-11-27 and leaves the holder 3.00%.

**The server side**, in `server/src/fund/`:

| File | What it is |
|---|---|
| `types.ts` | the `Fund` interface, so nothing above knows which fund is behind a balance |
| `benji.ts` | the real one, refusing every call, with the reasons and a six item list of what has to exist first |
| `demo.ts` | the stand-in, talking to the contract |
| `sweep.ts` | idle cash into the fund, no PIN, with the reasoning written out |
| `spend.ts` | redeem exactly what a payment is short, and nothing else |
| `index.ts` | one choice, made at boot, printed at `/v1/health` |

`server/src/soroban.ts` is new and does the two shapes of contract call: a read
is a simulation on an account that does not exist, costing nothing and signing
nothing; a write goes through the custodian, which is the only thing that can
sign, so it is already behind the PIN gate by construction.

**Where the PIN is and is not.** A deposit into the fund does not need one.
The contract only pays out to the account that paid in, so the money has not
left the person's control and no grant would make it safer; requiring a PIN
there would be the invest button in disguise. A payment does need one, and the
redemption that funds it rides on that payment's own grant rather than asking
twice. A hand-made deposit or redemption on the Earn screen is a deliberate
move, so it goes through the gate like anything else that signs on purpose.

**Endpoints.** `GET /v1/fund` reads position and rates, split into what the
fund pays and what Rinde keeps. `POST /v1/fund/sweep` puts idle cash to work
and is safe to call again. `POST /v1/fund/deposit` and `POST /v1/fund/redeem`
are grant-gated. `POST /v1/custody/pay` now covers its own shortfall first.

**Proved on testnet**, through the running API rather than in a test:
friendbot funded 10000 XLM, the sweep moved 9996.99 into the fund with no
button pressed and kept 2.998 as cash. A 25 XLM payment out of that 2.998
redeemed **23.0116194** to the stroop, left 9973.978 earning, and the
accrual was already running. Asking for 99999 was refused before a transaction
was built, naming the shortfall. A hand redemption needed the PIN; a bogus
grant and a replay were both refused. The signing log holds all five lines.

**What was still open then.** The 2 XLM float and the 1 XLM minimum were
picked, not derived; section 3.4 made them a preference. The sweep ran when
the balance screen loaded; section 4 made arrivals drive it. The Leash, Pledge
and Split screens ran on demo data; section 4.6 wired them.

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

### 4.1 Built, 2026-12-17 — step 6

The plan above, as it actually stands in `server/src/arrivals/`.

**Five doors, one destination.** `chains.ts` is the registry: Stellar,
Solana, Base, Ethereum, Polygon, each with its decimals, its CCTP domain,
its RPC and its stablecoin. `doorsFor()` makes one address per account per
chain on first ask, through the custodian, so an inbound transfer is
attributable without anybody quoting a reference number. The EVM doors are
three separate secp256k1 keys, the Solana door an ed25519 key written base58,
the Stellar door the account's own. Verified on chain before anything was
written against them: Sepolia USDC `0x1c7D4B19...C7238`, Base Sepolia
`0x036CbD53...3dCF7e`, Polygon Amoy `0x41E94Eb0...0e7582`, Solana devnet mint
`4zMMC9sr...DncDU`, all six decimals.

**Three watchers, all real.** Horizon `/payments` for Stellar, which counts
`create_account` as well as `payment` because the first money an account
gets arrives as the operation that creates it. `eth_getLogs` filtered on the
ERC-20 `Transfer` topic and the padded address for the three EVM chains,
reading six confirmations behind the head so a reorganisation cannot invent
an arrival. `getSignaturesForAddress` plus post-minus-pre token balances for
Solana. Each writes its mark only after everything before it is recorded, so
a crash re-reads a page rather than skipping one.

**The state machine.** `arrival_jobs`, exactly as §4 asks: `seen`,
`liquidating`, `liquidated`, `bridging`, `attesting`, `credited`, `earning`,
`done`, `blocked`. Two rules hold it up and both are in SQL rather than in
judgement. `(source_chain, network, source_ref)` is unique and the insert
does nothing on conflict, so a watcher that runs twice creates one job. A
move carries the state it expects in its `where`, so two workers cannot both
advance the same job and the loser is told it moved rather than writing over
the winner. `source_ref` is the Horizon operation id, or `txHash:logIndex` on
an EVM chain, because one transaction can carry several transfers and a
transaction hash alone would merge them.

**Event first, cron behind it.** A Stellar arrival enters at `credited` and
`driveJob` runs the sweep, which is what makes "money goes to work by
itself" true rather than true-when-you-look. `cron.ts` is the safety net,
off unless `ARRIVALS_CRON_SECONDS` is set: one pass for jobs that stopped
mid-leg, one for accounts nobody has looked at recently, spread over a batch
so it cannot run away. Neither pass can do harm by running twice.

**A leg that will never work stops costing money.** A failed leg counts an
attempt and writes the reason on the row; past `MAX_ATTEMPTS` the job stops
at `blocked`. Without that, a key the process cannot open means a job the
net retries every thirty seconds forever.

**What is not built.** The cross-chain legs. A job seen on Solana, Base,
Ethereum or Polygon goes straight to `blocked` with the reason written on
it, because carrying it to Stellar needs a signer on the source chain and
there is not one. `cctp.ts` carries Circle's real domain numbers (Ethereum
0, Solana 5, Base 6, Polygon 7, Stellar 27), the testnet contract addresses,
the Iris sandbox host, and `CCTP_TODO`, which is the list of six things
missing. A blocked row with a sentence on it beats a spinner that never
resolves.

**Proved on testnet, 2026-12-17.** Five doors made. Friendbot funded the
Stellar one; the watcher found it, the job was created, the sweep moved
9996.99 XLM into the venue and the job closed, with no button pressed. A
second real payment of 40 XLM from another Rinde account landed and went the
same way. Looking again found nothing new and left one row, which is the
idempotency the unique index is for. A sweep whose poll timed out was picked
up by the net two minutes later, found the money already in the venue, and
closed the job without depositing twice.

## 4.5 The offramp, 2026-12-17 — step 7

MoonPay, in `server/src/offramp/`, against sandbox credentials. Every fact
below was read off MoonPay's own API or docs on 2026-12-17, not remembered.

**The asset is XLM, and that was checked rather than chosen.** `GET
https://api.moonpay.com/v3/currencies` is public and needs no key. It lists
`xlm` with `isSellSupported: true` and `supportsTestMode: true`, and
`usdc_xlm` with `isSellSupported: true` but `supportsTestMode: false`. USDC
on Stellar is sellable live and not in sandbox, so this build sells XLM.
`eurc_xlm` is not sellable at all.

**MoonPay does not pull money, which sets the shape.** The person agrees a
sale on their side, MoonPay names a deposit address and a tag, and the
sending app puts the crypto there within 48 hours or the sale fails. So
Rinde signs a payment at the end of a cash out, and the PIN gates it.

**The memo is not optional.** `xlm` carries `supportsAddressTag: true`.
MoonPay hands out one deposit address and tells senders apart by the tag,
which on Stellar is a text memo. `payments.ts` gained memo support for this:
it is part of what the grant hashes, so it cannot be swapped after the PIN,
and it is validated in bytes because Stellar's 28 is a byte limit.

**What the grant is bound to.** The browser names a cash out and nothing
else. Destination, memo and amount are read off that row, which MoonPay
filled in. A stolen grant finishes one sale the account already started.

**URL signing.** HMAC-SHA256 over the query string including the leading
question mark, base64, URL encoded, appended last. MoonPay publishes a test
vector; the suite pins it, and pins the different value you get by dropping
the question mark, because that is the mistake their own docs call out.

**Webhooks.** `Moonpay-Signature-V2: t=<unix>,s=<hex>`, HMAC-SHA256 over the
timestamp, a dot, and the raw body, keyed on a third key from the Developers
page. The timestamp is checked as well as the signature, so a captured
request cannot be replayed to mark a sale paid. Mounted at
`/webhooks/moonpay`, outside `/v1`, because the origin check that guards the
browser API is wrong for a server with no origin and no cookie.

**The state machine.** `cash_outs`: `draft`, `quoted`, `awaiting_deposit`,
`sent`, `settled`, `failed`. Same discipline as `arrival_jobs`, and the move
out of `awaiting_deposit` is what guards the payment, so two requests racing
cannot both send. MoonPay's transaction id is uniquely indexed, so a webhook
that arrives twice or a reloaded redirect does not become a second sale.

**Limits are asked, not assumed.** MoonPay's minimum moves with the price,
so the currency list is read at runtime, cached for ten minutes, and marked
as a fallback when the call fails rather than shown as if it were checked.

**Proved on testnet, 2026-12-17.** A sale opened and its URL verified
against the secret. A grant for a different cash out was refused. The
deposit went out on chain with `memo_type: text` and the memo MoonPay named,
funded by a redemption from the venue under the same grant. A replay of that
grant moved nothing. A forged webhook was refused and a correctly signed one
settled the row.

**What is not built.** Live credentials, which are gated by MoonPay's
compliance review. A production sell host, which their docs do not publish.
Payout method selection: the widget defaults and Rinde does not steer it.
KYC state stays with MoonPay, which is where it belongs. `MOONPAY_TODO`
carries the list.

## 4.6 The three contracts, wired, 2026-12-17

The contracts had been deployed since step 4 and read back off the ledger, but
the screens still ran on demo data. This connected them.

**What the server grew.** `src/contracts/` holds one module per contract
(`leash.ts`, `pledge.ts`, `split.ts`), each one turning a contract call into
plain values and a contract error number into a sentence, plus `ids.ts` (the
deployed addresses, and `null` on mainnet because nothing is audited),
`people.ts` (a handle to an address, making a chain account for a handle that
has none) and `refusals.ts`. The routes are `/v1/leash`, `/v1/pledge`,
`/v1/split` and `/v1/people/:who`, and `ACTIONS` gained four more grant types,
so every call that signs is behind its own PIN grant.

**Three decisions worth naming.**

A grant is hashed against the resolved address, not the handle, so the browser
looks a handle up first and sends the address. A handle that changed hands
between the PIN and the call fails the hash instead of paying somebody else.

Opening a leash moves nothing, so it redeems nothing. Making a pledge and
paying a share both move money, so both call `coverPayment` first, exactly the
way a payment does.

Both contracts index by whoever made the thing, so a spender could not find
the leash opened for them and a witness could not find the pledge they are
meant to call. `contract_parties` (migration 007) is an index of who else was
named. State is still read off the ledger every time; the table only says
which ids to ask about.

**Proved on testnet, 2026-12-17.** Three real accounts. Ada opened a 50 XLM
leash for Bob (`c134e46a…`); Bob saw it under "opened for you" and spent 10 of
it to Cat (`0272859d…`); 100 was refused with "That is more than the leash
allows."; Cat was refused cutting somebody else's leash; Ada cut it
(`1e303a56…`) and Bob's next spend was refused with "That leash was already
cut.". Ada locked 25 XLM against a goal with Bob as witness
(`bc23e09a…`); resolving before the deadline was refused with "It is too
early."; Cat, who is not the witness, was refused; after the deadline Bob
called it kept (`de3f3ca8…`) and the money came back. Ada wrote a 36 XLM tab
(`23cbfbc3…`), Bob paid his share straight to her (`dc5920589…`), and paying
again was refused with "That share is already paid." Ada's balance moved by
exactly the sum of those legs and the fees.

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

### 3.3 Three venues, not one, 2026-12-17

Step 5 shipped with one place for money to earn and a wall where the real one
should have been. That was honest but brittle: a single venue that cannot take
money on mainnet is a single point of failure with a date on it.

**What the market actually looks like**, checked issuer by issuer against each
one's own SEP-1 file and against Horizon, not from memory:

| Venue | Testnet | Permissionless | Shape |
|---|---|---|---|
| Blend | yes, live | yes | lending pool, variable rate |
| BENJI (Franklin Templeton) | no | no, `auth_required` | money market fund |
| YLDS (Figure) | no | no, `auth_required` | yield-bearing stablecoin |
| USDY (Ondo) | issuer does not exist there | yes | price-appreciating treasury note |
| Spiko (EUTBL, USTBL) | unverifiable | unknown | tokenized T-bill funds |

No tokenized fund on Stellar exists on testnet. Blend is the only venue that
is live and permissionless on both networks, and that was verified by calling
the pool rather than by reading about it: `get_reserve_list` returns XLM,
wETH, wBTC and USDC, and every reserve had real borrowers against it and
interest accruing by the ledger.

**`server/src/fund/blend.ts`** reimplements Blend's own interest curve from
`pool/src/pool/interest.rs`: three straight segments joined at the reserve's
target utilization and at 95%, scaled by the pool's rate modifier, with the
backstop's cut taken off before suppliers see it. Reimplemented rather than
approximated, because a rate on screen that is nearly the pool's rate is a
number Rinde made up. It was checked against the live pool by hand before it
was written down.

Two things follow from Blend being a pool and not a fund, and both are on
screen rather than in a comment:

- The rate moves with borrowing demand and it can move a lot. Testnet's XLM
  reserve sits above 97% utilization with its rate modifier pinned at the
  ceiling, which quotes around 250% a year. That is what a free-money testnet
  does to a lending curve.
- A withdrawal can be refused. Blend will not let utilization pass a reserve's
  `max_util`, so a fully lent pool can make the money wait. It is still yours
  and still earning, and the refusal says exactly that.

That is why the default is the stand-in on testnet and Blend on mainnet rather
than Blend everywhere. `FUND_VENUE` overrides it.

**Rinde's spread on Blend is zero**, and it says so. Blend pays into the
holder's own position, so there is no point in the flow where a cut could be
taken without a vault contract of ours standing between the two. There is not
one. `BLEND_TODO` carries that as work rather than leaving the revenue model
to be assumed.

**Two fixes fell out of doing this for real**, both in `server/src/soroban.ts`:

- A simulation measures one ledger and the transaction lands on a later one.
  Blend accrues by the second, so the first live payment died over budget by
  44 CPU instructions out of 1.8 million. Simulated resources are now padded
  by a third before signing.
- A failed transaction used to report `FAILED` and nothing else. The
  contract's own reason is in the diagnostic events, so those are read, and a
  refusal is told apart from a network problem.

**Blend caps a withdrawal rather than refusing one.** Ask for ten times your
position and it empties it and reports success. That is safe, because the
money only ever returns to its own owner, but it would have Rinde print a
redemption of a number nobody could have redeemed. So the position is read
first and the refusal is Rinde's.

### 3.4 The float is a preference now, 2026-12-17

Step 5 kept 2 XLM in cash and would not move less than 1. Both were picked.
They are the defaults now, and the numbers belong to the account holder:
`server/migrations/004_fund_settings.sql` and `server/src/fund/settings.ts`,
with the Earn screen carrying the control.

The floor on the float is not a preference. Stellar closes an account that
cannot cover its base reserve, so the minimum is enforced in the schema as
well as in the code. No row means the defaults, so an account that never opens
the setting behaves exactly as it did before.

### 5.1 Built, 2026-12-15 — `server/`

First three tables are real and migrated, in `server/migrations/001_init.sql`:

- `accounts` — id, email, Argon2id password hash (null for Google-only),
  name, email_verified_at. Unique index on `lower(email)`.
- `handles` — `handle` is the primary key, which is the uniqueness guarantee.
  A row means the name is gone, whoever holds it. `account_id` is nullable so
  a released name stays reserved rather than returning to the pool. Partial
  unique index on `account_id` enforces one handle per account.
- `reserved_handles` — seeded with the brand, impersonation and partner names,
  in the table rather than in code so it grows without a deploy.
- `sessions` — `token_hash` (SHA-256 of the cookie value, never the value),
  `expires_at`, `revoked_at`, `rotated_from`. Revocable per row, which is what
  makes "sign out everywhere" a single UPDATE.

Second migration, `002_auth.sql`, adds what signing in needs:

- `oauth_identities` — (provider, subject) primary key. Google is a row beside
  the account, not a column inside it, so Apple or anything else later needs no
  migration.
- `oauth_states` — state and PKCE verifier per sign-in attempt, hashed, single
  use, ten minute life. A callback carrying a state we never issued is refused.
- `email_verifications` — token hash, single use, 24 hours.
- `rate_limits` — fixed window counters per bucket. In the database rather than
  in memory, because the deployed shape is many short-lived workers.

Endpoints built: `/v1/auth/{signup,login,logout,logout-all,verify}`,
`/v1/auth/google` and its callback, `/v1/me` (GET and PATCH), `/v1/me/handle`,
`/v1/handles/:handle`, `/v1/health`.

Google sign-in is finished code with no credentials. `/v1/auth/google` answers
503 and says so until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set,
and a deployed redirect URI needs the real domain
(`ROADMAP.md` prerequisites). Same for verification email: without
`RESEND_API_KEY` the link is logged, never sent and never returned in a
response.

### 5.2 Frontend wired to it, 2026-12-15

`app/app/src/lib/api.ts` is the only place the browser talks to the API. Every
call sends the cookie (`credentials: "include"`), and no code in the browser
can read it, because it is HttpOnly.

What moved off localStorage and onto the server: who you are, whether you are
signed in, and which handle you hold. `MockAccountProvider` asks `/v1/me` at
boot instead of reading a cookie it wrote itself.

What is still local, and still demo: the numbers. Balance, activity, leashes,
pledges and splits. The PIN moved to the server with step 3, below.

**The offline fallback is visible, not silent.** If `/v1/health` does not
answer, the app runs on its own demo data and every screen carries a "No
server. Demo data." badge. A fallback that looked like the real thing would be
a lie about what you are looking at.

Stack as built: Node + TypeScript, Hono (runs unchanged on Workers later),
`pg`, plain SQL migrations with a `migrations` table, `hash-wasm` for Argon2id,
Zod at every request boundary, Vitest against a real Postgres.

### 5.3 Custody and the gate, 2026-12-15 — step 3

Migration `003_custody.sql`: `chain_accounts`, `account_pins`,
`signing_grants`, `signing_log`.

**Who holds the key.** `src/custody/` is one interface with two
implementations. `local.ts` generates an ed25519 Stellar key here and wraps it
with AES-256-GCM under `CUSTODY_MASTER_KEY`; it throws in its constructor when
`NODE_ENV` is production. `turnkey.ts` is the one SECURITY.md 2.1 locks in and
is **not built**: it refuses every call and names what is missing, rather than
carrying a client written from memory against an API nobody verified.
`custody/index.ts` picks one at boot, and refuses to boot in production without
Turnkey. `chain_accounts.custodian` and `/v1/health` both say which is running.

**The gate.** `POST /v1/custody/pin/verify` takes the PIN plus the exact action
and its details, and returns a grant: single use, five minutes, bound to a
SHA-256 of those details. `POST /v1/custody/pay` spends it. The transaction is
built on the server from the same values, so the browser never sends an XDR and
a grant for two dollars cannot sign two thousand. The grant is in the response
body, held in memory; a cookie would ride along with every request and carry
the second lock with it.

PIN: Argon2id, 4 to 6 digits, obvious ones refused, five wrong tries locks it
for fifteen minutes, and a locked gate does not look at the PIN. Every attempt
to sign is logged, successful or not, without the payload or the signature.

**Proven on testnet, 2026-12-15.** Address
`GDXJKYC3T3KKSR4AWDY2K6AXFRNWDFGCBWPCGDCLW7MNBGW2SWSXMXK6` sent 25 XLM to
another Rinde account, transaction
`ed8ba5f90c1b50f306a0b2eca2059769564837325496e5c572d67da245935bd9`, ledger
6264148. The same grant was refused for a larger amount before that and refused
again as a replay after it. 117 tests.

## 6. Stack (confirmed; `server/` built on it 2026-12-15)

- **Frontend:** Next.js + React, same framework family as FLOAT (consistency
  for the user's own future maintenance, and a framework the user already
  knows).
- **API:** Node/TypeScript, edge runtime (Cloudflare Workers, matching
  FLOAT's own API choice) — tRPC for authenticated app routes, REST for
  webhooks/public API/MCP server surface (see `DEV_TOOLS.md`).
- **Contracts:** Rust 1.93, Soroban SDK **28.0.0** (what the workspace
  actually resolves, corrected 2026-12-15), Stellar CLI 30.0.1, wasm32v1-none.
- **Scaffold:** Scaffold Stellar (contracts + typed TS clients + React
  frontend in one project) as the starting skeleton — not started yet, see
  `PLAN.md` Phase 1.
- **DB:** Postgres with Row-Level Security (matches FLOAT's approach).
- **Indexer:** poll Stellar RPC `queryEvents` on an interval (start simple —
  a scheduled job/cron; FLOAT's Durable-Object-per-~10s pattern is the
  reference if a push-style indexer is needed later).
- **Custody:** Turnkey (MPC/TSS) — locked for the hackathon MVP, see §2.3.
  KMS envelope encryption (AWS/GCP KMS) stays documented as the fallback.

## 6.5 Auth/session layer (locked — 2026-12-13)

Sits in front of the API in §1's diagram: Google OAuth + email/password,
both converging to one self-issued session cookie (Auth.js/NextAuth v5
recommended — edge-runtime compatible, ships both providers). Full detail,
including why the session cookie is a separate concern from the PIN/
biometric signing gate, lives in `SECURITY.md` §5 and §2.3 — don't duplicate
it here, just note it's a real component of the system, not an
afterthought.

## 6.6 External integrations (what we actually depend on)

**All rows below are in scope for the hackathon MVP itself (2026-12-13
scope lock) — none deferred to "later" unless marked.**

| Category | Provider (MVP pick) |
|---|---|
| Custody (MPC/TSS) | **Turnkey** |
| Fiat on/offramp | **MoonPay** (sandbox/staging mode) — locked 2026-12-13 |
| Productive asset | BENJI (Franklin Templeton, Stellar) |
| Price oracles | Reflector + RedStone (SEP-40) |
| DEX aggregator — Solana | Jupiter |
| DEX aggregator — EVM family | 1inch / 0x / Odos |
| Bridge | Circle CCTP (primary), Axelar/LayerZero (fallback) |
| Stellar RPC | A Soroban RPC provider |
| Auth — Google | Google Cloud OAuth client |
| Email | Resend / Postmark / SendGrid |
| WebAuthn/biometric | SimpleWebAuthn (library) |
| Hosting/edge | Cloudflare Workers |
| DB | Supabase or Neon (managed Postgres) |
| Monitoring | Sentry or similar |
| KMS (fallback only, not primary) | AWS KMS or GCP KMS — see §2.3 |

**Still genuinely deferred:** Gloam (only if private-balance demand
materializes — `CONTEXT.md` §9.5). That's the only external integration
left in "later" status after this scope expansion.

## 7. Open architecture decisions (flag, don't silently decide)

- [x] Custody provider: **Turnkey** (MPC/TSS), locked for MVP — see §2.3.
- [x] Fiat partner final pick: **MoonPay**, locked 2026-12-13 — see §6.6.
- [x] EVM chain rollout order finalized by validated real traffic — see §2.1.
- [ ] Whether `rinde-arrival-receiver` needs to be its own on-chain contract
      or whether crediting happens purely in the off-chain router + existing
      `rinde-productive-balance` contract call. Lean toward the latter for
      MVP simplicity — fewer contracts to audit-review.
- [ ] Borrow-against-asset spend path's contract design (fast-follow, not
      MVP — don't block MVP build on designing this now).
- [ ] Whether a symmetric crypto-outbound offramp (Stellar → another chain)
      is in scope alongside the inbound Arrive flow — not yet decided, see
      `CONTEXT.md` §9.5.
