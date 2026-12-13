# Rinde — Product Requirements Document

Status: **Draft v1 — 2026-12-13.** Read `CONTEXT.md` first for the decision
history behind everything stated here as settled.

## 1. Vision

Rinde is a multichain money app where a user's balance is never idle. You
receive money, send money, split bills, lend a capped allowance to someone,
or lock funds against a goal — all the things a modern payment app does — but
every dollar you're not actively spending sits in a yield-bearing position
instead of a dead balance. Spending "unwinds" exactly the amount needed, at
the moment you need it, invisibly. Rinde starts on Stellar and is built, from
day one, to carry value in from any chain and make it productive.

## 2. Problem

- Tokenized real-world assets (money-market funds, and eventually tokenized
  equities) exist on-chain in real, growing size, but they are almost never
  used productively — only ~2.6% of tokenized stocks are used as DeFi
  collateral industry-wide, and Stellar's own ~$3-4B of RWA value sits next to
  only ~$187M of DeFi TVL on the same chain.
- Payment apps (Venmo/Cash App) give you a dead balance. DeFi apps give you
  yield but demand you manage positions, bridges, and gas yourself. Nobody
  gives a mainstream user both at once without asking them to think like a
  DeFi power user.
- Fintech apps that already do "productive balance behind spending" well
  (Talise, Gloam, Comparta, Pagor, Haawi) each solve *one* piece — privacy, or
  payroll, or instant dollar accounts — but none give the user something to
  actually *own and grow wealth in* behind their spending balance.
- Starting a crypto wallet today still means "first install an extension,
  find gas, manage a seed phrase" — a dealbreaker for a non-crypto-native
  user Rinde wants as its primary audience.

## 3. Target users (in priority order for MVP)

1. **Crypto-curious mainstream users** who want a Cash-App-like experience
   (send money by handle, split a bill) but want their balance to actually
   earn instead of sitting idle. No prior wallet, no seed phrase.
2. **Cross-chain holders** who have value (stablecoins, tokenized assets) on
   Solana or Arbitrum/Robinhood Chain and want it to arrive on Rinde/Stellar
   without manually bridging.
3. (Later, not MVP) **Developers/agents** who want to pay or be paid
   programmatically through Rinde's API/MCP server — see `DEV_TOOLS.md`.

## 4. Product pillars (map 1:1 to FLOAT's four modes, Stellar-native)

| Pillar | What it does | Primitive |
|---|---|---|
| **Send** | Pay anyone by handle (no address-copying) | MPP payment + muxed contract address |
| **Split** | Group tab; each person settles from their own Rinde balance | MPP payments, shared split record |
| **Leash** | Give someone (or an agent) a capped, time-limited, revocable spending allowance | `stellar token approve` |
| **Pledge** | Lock funds against a goal; a witness resolves it; auto-slash on timeout | Soroban escrow contract |
| **Productive Balance** *(new, Rinde-specific)* | Your idle balance sits in BENJI (Stellar RWA fund) instead of a dead stablecoin balance | BENJI position + borrow/redeem-at-spend logic |
| **Arrive** *(new, Rinde-specific)* | Send value from Solana/Arbitrum/Robinhood Chain; it lands on Stellar as spendable dollars, no visible bridge | Liquidation router → CCTP/bridge → Stellar |

## 5. MVP scope (what ships for the hackathon + v1) — expanded 2026-12-13

**Locked, full scope — in scope for the hackathon submission itself:**
- Rinde account creation (Google OAuth or email+password) with a
  Rinde-custodied Stellar wallet created automatically at signup, secured
  by **Turnkey MPC/TSS custody** (not deferred — see `SECURITY.md` §2.2) and
  gated by a PIN/biometric authorization step (`SECURITY.md` §2.3).
- Send, Split, Leash, Pledge — native Soroban implementations, with
  **ML-DSA post-quantum signing** on the Stellar adapter.
- Productive Balance: deposits/idle balance routed into BENJI; spend
  triggers instant redeem-at-spend (borrow-against-asset is still a
  fast-follow, not required for MVP — see `PLAN.md`).
- **Arrive (inbound):** liquidation router across Solana + the full EVM
  family (Arbitrum, Robinhood Chain, Ethereum, Base, Polygon, Avalanche —
  one `EVMAdapter` codebase, see `CONTEXT.md` §6) into Stellar.
- **Offramp (outbound), symmetric to Arrive:** Stellar → another chain —
  in scope for the hackathon submission, not architecture-only.
- **Fiat on/offramp** — a real, complete flow against **MoonPay's**
  sandbox/staging mode (locked 2026-12-13 — see `CONTEXT.md` §7). Live
  production credentials are a post-hackathon swap
  once partner compliance approval lands; the flow itself ships now.
- Handle-based identity (SNS-style; `@handle` instead of a raw address).
- Testnet deployment with real contract IDs/tx hashes for judge
  verification (`CONTEXT.md` §7 — testnet decision).

**Still explicitly out of scope (state honestly in the public README, per
FLOAT's own disciplined "Limitations" pattern):**
- Borrow-against-asset spend path (only instant-redeem-at-spend ships).
- Literal tokenized-stock custody/trading (BENJI is the MVP's productive
  asset; tokenized equities on Stellar aren't mature yet — see `CONTEXT.md` §3).
- External wallet connect of any kind (by design — see `CONTEXT.md` §6).
- Live (non-sandbox) fiat partner credentials — gated by real compliance
  approval timelines outside this project's control.

## 6. Non-goals (don't build these; they actively hurt focus)

- A general-purpose DeFi dashboard / yield aggregator across many protocols.
- A privacy/mixing product (that's Gloam's lane, not ours).
- NFTs, gambling, or token-launch features — explicitly out of scope, no
  validated demand found for Rinde's audience in this niche.

## 7. Success metrics

- **Hackathon:** working testnet product judges can verify on-chain, honest
  README, real innovation story (custodial multichain wallet + liquidation
  router + productive balance, not just "another Stellar payments app").
- **Post-hackathon (v1):** activation (% of signups that fund an account and
  complete one Send/Split/Leash/Pledge action), retention (7-day/30-day
  return rate), and — the business-model-defining metric — **% of total
  balance held productively vs. idle** at any time. This last one is the
  number that proves the "zero idle cash" thesis is actually working.

## 8. Business model (why this isn't a throwaway project)

1. Spread/fee on the productive-balance yield (standard fintech margin on a
   money-market-fund-backed balance, similar to how neobanks monetize
   "high-yield" accounts). **Live at launch.**
2. Small FX-style spread on the liquidation-bridge "arrive" flow (cost of
   invisible cross-chain conversion). **Live at launch.**
3. Developer/agent API usage fees (see `DEV_TOOLS.md`) — **revised
   2026-12-13: build the metering/API-key-quota layer with the MVP itself**
   (cheap, since the REST API + MCP server + SDK already ship as the
   dev-tools track — this is additive billing on infra we're building
   anyway, and a real Market-fit/Innovation story for judges). **Honest
   caveat:** actual *revenue* from this line still depends on third-party
   developers/agents choosing to integrate, which takes real trust and
   won't show up in volume during the hackathon — so this is "monetization
   -ready at launch," not "collecting real revenue at launch."
4. B2B — white-label the custodial multichain wallet core + liquidation
   router for other fintechs wanting "any chain in, productive balance out"
   without building it themselves. **Confirmed still "later" on review** —
   needs a proven security/audit track record, dedicated multi-tenant
   infra, and a compliance review per client, none of which exist at MVP
   stage.

See `CONTEXT.md` §7.5 for the full reasoning and the validated candidates
for a possible second productive asset alongside BENJI (not yet locked).

## 9. Risks (tracked honestly, not hidden)

| Risk | Mitigation |
|---|---|
| Custodial wallet = real regulatory surface | Testnet-only for hackathon; legal review required before any real-money mainnet custody rollout — see `SECURITY.md` |
| Liquidation router touches many chains' DEX liquidity at once (Solana + 5-6 EVM chains) | `EVMAdapter` is one codebase across the EVM family, but still prove Solana→Stellar end-to-end first, then roll chain-by-chain rather than all at once |
| BENJI / Soroban tooling (Smart Account Kit, MPP) is young/unaudited-adjacent | Conservative caps at launch, explicit "Limitations" section, no claims beyond what's verified |
| Fiat partner (MoonPay) live approval is outside our control/timeline | Build and demo the full flow against sandbox mode for the hackathon; swap to live credentials once approved, don't block the MVP on it |
| Turnkey (MPC/TSS) is a new vendor dependency, not something we control the uptime/roadmap of | Real SDK integration, but keep the KMS envelope-encryption design documented as a fallback path if Turnkey integration hits a wall |
| "We're first" overclaiming | Validated competitor research exists (`CONTEXT.md` §9.6: Tria, TopNod, Prism, Tokeshare) — state the narrow, defensible claim, not a broad one |
