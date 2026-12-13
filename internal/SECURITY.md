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

### 2.1 MVP: KMS envelope encryption

1. At account creation, Wallet Core generates a keypair per `ChainAdapter`
   (Stellar first) **in a process that never writes the raw private key to
   disk unencrypted.**
2. Each key is encrypted with a per-account **data encryption key (DEK)**.
3. The DEK itself is encrypted ("wrapped") by a **master key** held in a
   managed cloud KMS (AWS KMS, GCP KMS, or HashiCorp Vault — pick exactly
   one for MVP, see `ARCHITECTURE.md` §7 open item).
4. What's persisted in Postgres: the wrapped DEK + wrapped key material
   only. Never a raw private key, ever, in any table, log, or backup.
5. To sign: Wallet Core calls KMS to unwrap the DEK (KMS never returns the
   master key itself), decrypts the key material in memory, signs, then
   discards the decrypted material. The unwrapped key exists in memory only
   for the duration of the signing call.
6. **Access control on the unwrap/sign path is the whole security model** —
   this must require a valid, fresh user session token, must be rate-limited
   per account, and must be logged (who/what triggered a sign, not what was
   signed in plaintext if that itself is sensitive).

### 2.2 Production roadmap: MPC/TSS

KMS envelope encryption is a reasonable MVP bar but has a single-point-of-
failure property: whoever can call "unwrap + sign" with valid credentials
can move funds. The funded-production target is **threshold signatures
(MPC/TSS)**, where no single process/party ever reconstructs a complete
private key — a transaction is co-signed by multiple independent key
shares, so compromising one component isn't enough.

Two paths, not yet decided (flag to user before committing engineering time):
- **Build it ourselves** — real cryptographic engineering risk, not
  recommended for a small team pre-funding.
- **Integrate a wallet-infrastructure provider** (Turnkey, Fireblocks,
  Privy, Dfns are the real options as of 2026) — faster, offloads the
  hardest security engineering to a specialist, costs money/vendor
  dependency. **Recommended default if/when this becomes a funded
  priority — not committed yet, needs explicit user sign-off.**

### 2.3 Hard separation rules (non-negotiable, apply from day one)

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

## 5. Auth & session

- Passkey (WebAuthn) preferred, password fallback. No crypto-native
  "sign a message with your wallet" auth, since there's no external wallet
  to sign with by design.
- Session tokens short-lived, refresh via a secure flow; "sign out
  everywhere" available in Settings (see `UX.md` §10).
- Rate limiting and anomaly detection on the sign-in and signing paths —
  this is the highest-value target for an attacker in a custodial system.

## 6. Regulatory posture (track honestly, don't assume away)

- MVP/hackathon: **testnet-only**, labeled everywhere, no real custody of
  real-value funds.
- Before any mainnet rollout with real user funds: **explicit legal review
  of money-transmission / VASP licensing exposure in whatever jurisdiction(s)
  Rinde will operate in.** This is listed as a precondition, not a
  nice-to-have, in `PRD.md` §9 risks and `CONTEXT.md` §6.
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

- [ ] Confirm KMS provider (AWS/GCP/Vault) — see `ARCHITECTURE.md` §7.
- [ ] Decide MPC/TSS path (build vs. Turnkey/Fireblocks/Privy/Dfns) —
      **not an MVP blocker, but flag before any real-money mainnet work.**
- [ ] Legal review scheduling for custodial money-transmission exposure —
      precondition for mainnet, track as a real roadmap item in `PLAN.md`.
- [ ] Incident response runbook (who gets paged, key rotation steps) —
      write once there's a production system to actually respond for.
