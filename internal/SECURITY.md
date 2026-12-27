# Rinde — Security Model

Status: **Draft v1 — 2026-12-13.** This is the most important doc to keep
current and honest. Read `CONTEXT.md` §6 first for why Rinde is custodial at
all before reading how.

## 1. What "custodial" means here, precisely

Rinde generates and holds the signing keys for every user's multichain
wallet on their behalf. The user authenticates to their Rinde account
(passkey/password); Rinde's Wallet Core signs transactions on their
instruction. The user never sees or manages a seed phrase. This is the
explicit, locked product decision (see `CONTEXT.md` §6) — this document
exists to make that decision safe, not to re-argue it.

**This is a real regulatory surface.** Custodial wallets can trigger money
transmission / virtual asset service provider (VASP) licensing requirements
depending on jurisdiction. **Do not take this lightly just because it's a
hackathon.** MVP policy: testnet-only, explicitly labeled as such everywhere
a real user could be confused, no real-value custody until a real legal
review happens. This is a precondition for mainnet, not a someday-maybe.

## 2. Key management architecture

### 2.1 LOCKED — Turnkey (MPC/TSS), ships with the hackathon MVP

**Decided 2026-12-13: this is the MVP custody backend, not a deferred
production upgrade.** Turnkey is a real SDK integration (not a product
gated by a slow approval process), so it's buildable inside the submission
window.

1. At account creation, Wallet Core provisions a Turnkey sub-organization
   (or equivalent per-account scoping Turnkey offers) and generates a
   keypair per `ChainAdapter` (Stellar first) through Turnkey's API —
   **no process of ours ever holds a complete private key.**
2. A transaction is co-signed across independent key shares Turnkey
   manages; compromising one component is not enough to move funds.
3. What's persisted in our own Postgres: Turnkey organization/key
   *references* only (IDs), never key material of any kind, wrapped or
   otherwise.
4. To sign: Wallet Core calls Turnkey's signing API with the built
   transaction; Turnkey returns a signature, never raw key material.
   **This call is gated by §2.3's PIN/biometric check, not by the session
   cookie alone.**
5. **Access control on the sign-request path is the whole security
   model** — this must require a valid, fresh user session token, must be
   rate-limited per account, and must be logged (who/what triggered a
   sign, not what was signed in plaintext if that itself is sensitive).
6. Testnet and mainnet use separate Turnkey organizations — hard
   separation so a testnet bug can't touch real custody.

### 2.1a What was actually built, 2026-12-27

The plan above is now code in `server/src/custody/turnkey.ts`, against
Turnkey's own `@turnkey/http` and `@turnkey/api-key-stamper`.

**Why their SDK and not our own client.** Every Turnkey call is authenticated
by an `X-Stamp` header: a signature over the exact request body, base64url
JSON of `{publicKey, scheme, signature}`. Their published documentation gives
the field names and the `SIGNATURE_SCHEME_TK_API_P256` scheme but states
neither the hash nor the signature encoding, and the stamper source we went
looking for returned 404. Writing that by hand would have been guessing at
cryptography and would have produced exactly what the old stub warned about:
code that looks finished and fails on the first call. Their package does it.

**The mapping, which is ours.**

- A key reference is `subOrganizationId:address`. Signing needs both, because
  `signWith` names the address and the request is made against the
  sub-organization that owns it. A reference without a colon came from the
  local custodian and is refused by shape.
- Provisioning creates one sub-organization per account per chain, with a
  single-user root quorum, which is the honest description of a custodial
  product: the server alone can authorize.
- Stellar signs ed25519 over the 32 byte transaction hash, so the payload is
  that hash with `HASH_FUNCTION_NOT_APPLICABLE`. Their API rejects anything
  else for ed25519, because RFC 8032 hashes internally.
- EVM signs secp256k1 over the keccak of the serialized transaction, so the
  payload is the serialization and Turnkey applies `HASH_FUNCTION_KECCAK256`.
- Stellar's derivation path is Turnkey's documented `m/44'/148'/0'/0'/0`, not
  the `m/44'/148'/0'` that SEP-5 made familiar. A different path is a
  different key and therefore a different address.

**The bug this found, which was the real risk.** `custodian()` chose one
backend globally, so the moment Turnkey credentials existed, every account
was rerouted onto it, including accounts whose keys the local custodian had
generated and which Turnkey has never heard of. Every signature in the
product would have failed: no payments, no borrowing, no stock spending. The
`custodian` column has been on `chain_accounts` and `house_keys` since the
schema was written and nothing read it back. Now `custodianFor(name)` routes
by that column, so a key is signed for by whoever made it, and configuring
Turnkey changes what happens to the next key rather than to every key.
`test/turnkey.test.ts` holds that as a regression test.

**Two things the audit pass caught afterwards.** The signing log in
`arrivals/bridge.ts` recorded whichever custodian was active rather than the
one holding that door's key, so after a switch the audit trail would have
named the wrong signer for every bridge signature, which is worse than not
logging. And the EVM recovery id was read straight through as a parity bit:
Turnkey documents `v` as "00" or "01", but ECDSA recovery ids are written 27
and 28 in plenty of places, and a 27 used as parity serializes cleanly and
then recovers to the wrong address. Both spellings are now read and anything
else is refused.

**What is not proven.** No call has been made to Turnkey's API, because there
is no Turnkey account yet. The request shapes come from their SDK's own
generated types, so they are right by construction rather than by memory, but
the wire is unproven and the README says so.

### 2.2 Fallback path: KMS envelope encryption

Kept documented, not primary: if the Turnkey integration hits a wall
inside the submission window, fall back to envelope encryption — generate
a keypair server-side, encrypt it with a per-account data encryption key
(DEK), wrap that DEK with a master key in a cloud KMS (AWS KMS or GCP
KMS). This has a single-point-of-failure property Turnkey's MPC/TSS model
doesn't (whoever can call "unwrap + sign" with valid credentials can move
funds), which is exactly why it's the fallback, not the plan.

### 2.3 Transaction-level authorization gate (PIN/biometric)

**This is a second, distinct factor from login — not the same thing twice.**
Login (Google OAuth or email+password, see §5) proves "this is your
account" and gets you into the app. It does **not** by itself authorize
Wallet Core to sign anything. At the moment the wallet is generated during
onboarding, the user sets up one of:

- **Device biometric (preferred when available)** — a WebAuthn credential
  bound to the device (fingerprint/FaceID). Never leaves the device; Rinde
  only ever receives a signed assertion, never the biometric data itself.
- **PIN (fallback for devices without a biometric sensor)** — hashed with
  Argon2id server-side, same as the password path. Raw PIN is never stored,
  never logged.

Every money-moving action (Send, Leash grant, Pledge lock, Arrive credit
confirmation) requires a fresh pass through this gate before Wallet Core's
Turnkey sign-request path (§2.1 step 4) is invoked — it is a hard precondition on the
signing call, not a UI-only speed bump. This directly reduces the blast
radius of a compromised session cookie alone: an attacker with a stolen
session still can't move funds without also passing the device-bound
biometric or the PIN.

### 2.3a Built, 2026-12-15 — the gate, in code

Migration `003_custody.sql` and `server/src/{pins,grants,payments,chain-accounts}.ts`.

- PIN is Argon2id in `account_pins`, never stored and never logged. 4 to 6
  digits; obvious ones refused; five wrong tries lock the row for fifteen
  minutes, and a locked row is not checked against the PIN at all.
- A pass through the gate issues a row in `signing_grants`: token stored as
  SHA-256, single use, five minutes, bound to `action` plus a SHA-256 of the
  action's details.
- Spending it is the UPDATE that checks it, so two requests racing with one
  grant produce one signature and one refusal.
- The browser never sends a transaction. `POST /v1/custody/pay` takes a
  destination and an amount and the server builds the transaction from them,
  hashing the same values it checks the grant against. This is the difference
  between the PIN gating the action and the PIN gating a screen.
- `signing_log` records every attempt with its outcome. Never the payload,
  never the signature.

What is **not** done: the custodian is `local-dev`, which generates the key on
this server and wraps it under `CUSTODY_MASTER_KEY`. Real keys, real
signatures, not real custody. It refuses to run on mainnet, whatever else is
set, so real money can never be behind it.
Turnkey (2.1) is still the ship-blocking item for mainnet.

### 2.4 Post-quantum signatures (ML-DSA, Protocol 30) — locked decision

Adopted for a reason specific to being custodial, not as a generic feature:
a non-custodial wallet's broken signature scheme compromises one user; our
KMS signs on behalf of *every* account, making it a much bigger single
target. `StellarAdapter` should support ML-DSA (post-quantum signature
verification, live since Protocol 30 "Bell") as a near-term Wallet Core
item — cheap to build in while the account model is still being designed,
expensive to retrofit after accounts already exist on a classical scheme.
Not MVP-blocking, but don't let it slip indefinitely either (see
`ROADMAP.md`).

### 2.5 Hard separation rules (non-negotiable, apply from day one)

- Testnet KMS key ring/project is **never** the same as the mainnet one.
- No developer, including the project owner, should need direct access to
  raw unwrapped key material in the course of normal operations — all
  signing goes through the Wallet Core's controlled path.
- Backups of the Postgres DB are encrypted at rest and contain only wrapped
  key material anyway (defense in depth, not the only control).
- Any incident involving unexpected signing activity triggers an immediate
  KMS key rotation plan (documented, not improvised in the moment).

## 3. Application-layer controls

- **Leash caps are enforced on-chain** (`stellar token approve`), not just
  as an app-level promise — even if the app layer were compromised, a Leash
  grant cannot exceed its on-chain-enforced cap. This is the same ledger-
  enforced discipline that made this primitive attractive in the first
  place (see `CONTEXT.md` §8).
- **Pledge funds sit in a Soroban escrow contract**, not in the user's
  freely-spendable balance — the contract, not app logic, enforces the
  witness/deadline/slash rules.
- **Chain is authoritative for money, Postgres is a read-cache only** (see
  `ARCHITECTURE.md` §1/§5) — this means even a fully compromised app
  database cannot be used to fabricate a balance; every balance claim is
  reconcilable against real chain state via `queryEvents`.

## 3.5 Spending a share (added 2026-12-27)

Two new gated actions, `stock.buy` and `stock.spend`, on the same grant
machinery as everything else that signs on purpose: the server hashes the action
and its details into the grant, so a confirmation for one payment cannot be
replayed as another. For a spend the hashed details are the destination and the
amount **received**, which is what the person was shown.

The control specific to this path is the ceiling on what may be sold. A path
payment is handed a limit rather than a price, and an unbounded limit against a
thin order book is an account-draining bug with no error message. So:

- The ceiling is the live quote plus `SLIPPAGE`, one per cent, and the test
  suite asserts that constant stays at or under two per cent. A margin that
  grows without anybody noticing stops being a margin and becomes permission.
- The quote is read at the moment of spending, never cached. A price that moved
  between the quote and the signature is the single case the ceiling exists to
  catch, and a cached quote would hide it.
- A refusal for `op_over_sendmax` or `op_under_destmin` is reported as a price
  that moved and the person is asked again, rather than retried silently.
- The holding is checked against the ceiling before anything is signed, so a
  person short of stock gets a sentence naming both numbers instead of a
  Horizon result code.

Nothing here is a tokenized security, and the mainnet slot for the asset is
`null` deliberately. Anyone filling it should read section 4.7 of
`ARCHITECTURE.md` first: a real instrument brings a permissioned issuer, a real
price feed, a disposal that is taxable, and a market that closes while the
ledger does not.

## 4. Liquidation/bridge router risk (the "Arrive" flow)

- Each inbound transfer must be tracked through an idempotent state
  machine (`arrival_jobs` — see `ARCHITECTURE.md` §4/§5) so a crash or retry
  cannot double-credit or double-liquidate a user's funds.
- DEX aggregator calls on the source chain must have slippage limits —
  never liquidate "at any price."
- Bridge calls must be monitored for stuck/failed state; a user-visible
  arrival tracker (see `UX.md` §8) also serves as an operational signal —
  if a transfer is stuck for too long, alert ops, don't let it silently fail.
- Per-chain, per-asset allowlist — Rinde should only accept liquidation of
  assets it has actually verified (issuer, flags like allowlist/clawback
  status) — never blindly accept-and-liquidate an arbitrary token (same
  caution the Stellar ecosystem docs themselves flag for any asset
  integration).

## 5. Auth & session (locked — 2026-12-13)

**Two sign-up/login paths, both converging to one self-issued session
cookie.** No crypto-native "sign a message with your wallet" auth, since
there's no external wallet to sign with by design (§1).

1. **Email + password.** Argon2id-hashed password in Postgres, email
   verification on signup.
2. **Google OAuth 2.0.** Standard code flow: redirect to Google's consent
   screen → callback with a code → our API exchanges it for tokens at
   Google's token endpoint → verify the ID token → upsert the user record.
3. **Either path converges here — we issue the session ourselves.** There
   is no external cookie source; Google's own cookies are irrelevant to us.
   Recommended mechanism: **Auth.js (NextAuth v5)**, which has Cloudflare
   Workers/edge-runtime support and ships both a Google provider and a
   Credentials (email/password) provider, instead of hand-rolling OAuth and
   session management separately. It sets the session as a cookie —
   `HttpOnly`, `Secure`, `SameSite=Lax`, scoped to our real domain (not
   `localhost` — Google OAuth redirect URIs need a real domain anyway, see
   `ARCHITECTURE.md`/`ROADMAP.md` prerequisites) — short-lived with
   rotation/refresh.
4. **This session cookie authenticates the app (`you're logged in`) — it
   does NOT by itself authorize signing.** That's a separate, harder gate —
   see §2.3's PIN/biometric requirement. A stolen session cookie alone
   cannot move funds.
5. "Sign out everywhere" (`UX.md` §10) needs a real revocation path: either
   a server-side session table we can invalidate rows in, or a short-lived
   JWT + refresh-token pair where we revoke the refresh token on request.
6. Rate limiting and anomaly detection on sign-in, the PIN/biometric gate,
   and the signing path — this is the highest-value target for an attacker
   in a custodial system.

## 6. Regulatory posture (track honestly, don't assume away)

- MVP/hackathon: **testnet-only**, labeled everywhere, no real custody of
  real-value funds.
- **Fiat on/offramp (MoonPay, locked 2026-12-13) is built for real in the
  hackathon MVP, but against sandbox/staging credentials only**
  (`CONTEXT.md` §7) —
  live production credentials are gated by that partner's own compliance
  approval, which is outside this project's control/timeline. Don't
  represent the sandbox flow as live-money-capable in the README.
- Before any mainnet rollout with real user funds: **explicit legal review
  of money-transmission / VASP licensing exposure in whatever jurisdiction(s)
  Rinde will operate in**, which now also covers the fiat on/offramp
  partner relationship, not just custody. This is listed as a
  precondition, not a nice-to-have, in `PRD.md` §9 risks and `CONTEXT.md` §6.
- Compliance posture should mirror FLOAT's own stated discipline: an honest
  "Limitations" section, no overstated security claims, clear disclosure
  that contracts are unaudited at MVP stage.

## 7. Audit posture

- Soroban contracts (`rinde-send`, `rinde-split`, `rinde-leash`,
  `rinde-pledge`, `rinde-productive-balance`) are **unaudited at MVP/
  hackathon stage** — state this plainly in the public README, same as
  FLOAT does for its own Solidity contracts. No claims beyond what's true.
- Conservative caps (small max Leash/Pledge amounts, small productive-
  balance position sizes) recommended for any post-hackathon mainnet test
  period, before any audit happens.

## 8. Open items (keep current)

- [x] Custody path decided: **Turnkey, ships with the hackathon MVP**
      (§2.1) — KMS (AWS/GCP) kept only as the documented fallback (§2.2).
- [x] Fiat partner final pick: **MoonPay** (sandbox mode for the
      hackathon) — locked 2026-12-13, see `ARCHITECTURE.md` §7.
- [ ] Legal review scheduling for custodial money-transmission exposure
      AND the fiat on/offramp partner relationship — precondition for
      mainnet/live credentials, track as a real roadmap item in `PLAN.md`.
- [ ] Incident response runbook (who gets paged, key rotation steps) —
      write once there's a production system to actually respond for.
- [ ] Build ML-DSA post-quantum signing into `StellarAdapter` (§2.4) — now
      **in scope for the hackathon submission itself**, not deferred.
- [ ] If/when private-balance demand shows up: pursue a Gloam integration,
      not an in-house ZK build — see `CONTEXT.md` §9.5. (Only item still
      genuinely deferred after the 2026-12-13 scope expansion.)
