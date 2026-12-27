# Rinde — UX Flow & Screen Map

Status: **Draft v1 — 2026-12-13.** Read `PRD.md` and `ARCHITECTURE.md` first.
This is the shape of every screen, not final visual design — design detail
comes once this flow map is approved.

## 0. Design principles

- **Feels like a fintech app, not a crypto app.** No seed phrases, no gas
  prompts, no "connect wallet" button, no chain-picker as the first thing a
  user sees.
- **Chain detail is available, never required.** Power users can drill into
  "which chain is this on," everyone else never needs to know.
- **Every balance screen answers "is my money working right now?"** — the
  productive-balance state is always visible, not buried in a settings page.
- **Honesty in the UI mirrors honesty in the README** — if something is
  testnet-only or a fast-follow feature, the UI says so instead of pretending.

## 1. Landing page (unauthenticated, marketing)

- **Hero:** one sentence — "Your money, any chain, always yielding." CTA:
  "Get started" / "Create your Rinde account."
- **How it works strip:** 3-4 steps — Sign up → money arrives from anywhere →
  it works for you (BENJI) → spend normally, it's still yours.
- **Trust section:** what Rinde is (custodial wallet, what that means in
  plain language), security posture summary (link to a plain-language
  security page, not raw `SECURITY.md`), testnet/mainnet status disclosure.
- **Supported chains strip:** Stellar (live), Solana / Arbitrum / Robinhood
  Chain (arrival support — label honestly as "receive from" vs "live on").
- **Footer:** legal (ToS/Privacy — placeholder until real legal review),
  links to public repo (hackathon requirement), docs/API for developers.
- **Secondary CTA for developers/agents:** "Build with Rinde" → developer
  portal (see `DEV_TOOLS.md`).

## 2. Onboarding (the critical path — this has to feel like Cash App, not MetaMask)

1. **Sign up** — two paths: **Google OAuth** or **email + password** (no
   crypto-specific step here at all — see `SECURITY.md` §5 for the auth
   mechanism).
2. **Choose your handle** — `@handle` claim screen (SNS-style identity from
   `PRD.md` §4). Real-time availability check.
3. **Set up your wallet PIN/biometric** — a **separate** step from sign-up,
   required before the wallet exists. Device biometric (fingerprint/FaceID
   via WebAuthn) if the device supports it, otherwise a numeric PIN. Frame
   it to the user plainly: "this confirms it's really you every time you
   move money" — it's not the account login, it's the money-movement lock
   (see `SECURITY.md` §2.3). No skipping this step — wallet generation in
   step 4 depends on it existing.
4. **Account created** — behind the scenes, Wallet Core provisions the
   account's key material (KMS-wrapped) and derives the Stellar address via
   `StellarAdapter`. **The user sees none of this as a "wallet setup" step —
   it's just "your account is ready."**
5. **Fund your account** (first action, not a forced step) — three visible
   options:
   - "Receive from a friend" → `/receive`: the handle, a QR of
     `/send?to=handle`, copy and share. Built 2026-12-15.
   - "Add money" → `/arrive`, the deposit addresses; clearly marked while
     still testnet-only.
   - "Skip for now" → a text link, not a third option with equal weight,
     landing on an empty-state Home with a clear CTA and never a dead end.
6. **(Optional, phase 2) Light KYC** — only if/when required by custody
   compliance review (see `SECURITY.md` regulatory posture). Not in MVP.

### 2a. Log in (the returning half of the door, built 2026-12-15)

Sign up creates an account; `/login` finds one that already exists. Both
screens are the same shape: email and password first, Google after a labelled
rule, the fine print and the link to the other door underneath. The two paths
converge on one session cookie, as `SECURITY.md` §5 locks it.

- `/login` and `/signup` both redirect to `/home` when a session already
  exists, and every signed-in route redirects to `/login` when one does not.
- The browser half of the session lives in `app/app/src/lib/session.ts`: a
  `rinde_session` cookie carrying an opaque id, plus the account in
  localStorage. The server will own the cookie and replace the localStorage
  half with a `/me` call. **Nothing there is a credential**, and the PIN gate
  stays a separate lock.
- Log in only recognises accounts opened in that browser, because there is no
  account server yet. The real version checks the password or the Google token
  before issuing the cookie; the screen does not change.
- Sign out drops the cookie and leaves the account. Reset demo forgets it.

### 2b. Handle rules (built 2026-12-15)

In `app/app/src/lib/handle.ts`, so the page only renders the verdict:

- 4 to 20 characters, `a-z0-9_`, must start with a letter and hold at least
  two letters.
- A reserved list (`rinde`, `admin`, `support`, ...) so nobody can pose as us.
- A word filter over a leetspeak-normalised reading of the handle, with a
  second reading that collapses repeated letters so `fuuuck` and `a_s_s` are
  caught too. A short allowlist runs first, or the filter refuses Scunthorpe,
  analysis and shiitake.
- **A handle is unique across Rinde, so it is scarce.** The registry in the
  same file holds the names that are gone, and `claimHandle` adds the one you
  take, so a second account cannot have it. The live version is a unique index
  on the server, checked at claim time, not only at keystroke time.
- **A taken name comes back with three that are free.** `suggestHandles` builds
  the candidates a person would have tried anyway (`name1`, `realname`,
  `name26`, `itsname`, `name_`, `namehq`, ...) and runs every one back through
  `checkHandle`, so a suggestion is never reserved, blocked or already held.
  One tap fills the field.
- **It is a Rinde handle, not a name service.** It works between Rinde accounts
  and nowhere else. It is not an ENS or SNS domain, not `name.rinde`, not
  `name@rinde`, and not a wallet address. The page says so under the field so
  nobody expects to resolve it from another app.
- **Wired to the API, 2026-12-15.** Shape is answered in the browser as you
  type; whether the name is free is a debounced call to
  `GET /v1/handles/:handle`, and the claim is `POST /v1/me/handle`. If somebody
  takes the name between the check and the claim, the unique index refuses it
  and the screen shows the clash with fresh suggestions rather than pretending.
- **It is a screen, not a guarantee.** The word filter still needs a report
  path. The reserved list is now a table, not a bundle.

## 3. Home / Dashboard (the screen a returning user lands on)

- **Balance headline** — total balance, with an explicit "yielding" badge/
  indicator (this is the thesis made visible: not just a number, but a
  statement that the number is working).
- **Quick actions row** — Send, Split, Leash, Pledge, Add money.
- **Activity feed** — recent sends/receives/splits/leash-usage/pledge
  events, each backed by a real on-chain event (never a row with no tx
  behind it — FLOAT's "no mocks" discipline extended to the UI).
- **Productive balance detail (expandable)** — how much is in BENJI, current
  yield rate if available, plain-language explainer link ("why is my money
  in a fund?").

## 4. Send

1. Enter `@handle` or scan QR.
2. Enter amount + optional note.
3. Confirm — show what's actually happening under the hood in one line
   ("this may briefly convert from your productive balance") without
   demanding the user understand Soroban. **This confirm step is where the
   PIN/biometric gate fires** (`SECURITY.md` §2.3) — every money-moving
   confirm screen in this doc (Send, Leash, Pledge, Arrive crediting) does
   the same, not repeated per section below.
4. Success screen with tx reference (link to explorer for power users).

## 5. Split

1. Create a split — amount, description, add participants by handle.
2. Each participant gets a notification with their share and a one-tap
   settle button (settles from their own Rinde balance — no manual entry).
3. Split detail screen — who's paid, who hasn't, nudge/remind action.

## 6. Leash (capped, revocable spending allowance)

1. "Give someone (or an agent/API key) a spending allowance."
2. Set: recipient (handle, or a developer/agent API key — see
   `DEV_TOOLS.md`), cap amount, expiry, optional merchant/purpose label.
3. Confirm — this calls `stellar token approve` under the hood via
   `rinde-leash`; UI shows "they can spend up to $X until [date], you can
   revoke any time."
4. Active leashes list — usage-to-date bar, one-tap revoke.

## 7. Pledge (locked funds + witness + deadline)

1. "Lock funds against a goal."
2. Set: amount, goal description, witness (a handle who confirms
   success/failure), deadline.
3. Confirm — funds move into the `rinde-pledge` escrow contract.
4. Pending pledges list — status (awaiting witness / resolved / expired →
   auto-slashed after grace period), with the keeper-slash behavior
   explained plainly if it ever triggers.

## 8. Arrive / Send out / Add cash (cross-chain + fiat, locked 2026-12-13)

**Arrive (inbound, crypto):**
1. "Add money from another chain."
2. Pick source chain (Solana + the full EVM family — Robinhood Chain,
   Arbitrum, Ethereum, Base, Polygon, Avalanche — labeled per actual build
   status as each rolls out; never overstate what's live).
3. Show the deposit address (per-account, per-chain, from `ChainAdapter`) +
   a plain warning: "only send [supported assets] on [this chain] to this
   address."
4. **Arrival tracker screen** — while the liquidation/bridge router (see
   `ARCHITECTURE.md` §4) works, show real status states (detected →
   converting → bridging → credited), not a spinner with no information —
   this builds trust in exactly the invisible-but-honest way the product
   needs.
5. Success — funds appear in Home balance, already routed into productive
   balance.

**Send out (outbound, crypto — symmetric to Arrive):**
1. "Send to another chain."
2. Pick destination chain + address, amount — same adapter path as Arrive,
   reversed.
3. Same tracker-screen pattern (redeeming from productive balance →
   converting → bridging → confirmed on destination chain).

**Add/withdraw cash (fiat, via MoonPay sandbox, locked 2026-12-13):**
1. "Add cash" or "Cash out" from Home.
2. Standard partner-hosted flow (bank/card on their side) — Rinde shows
   this is running against sandbox credentials during the hackathon build,
   not live money, with the same honesty the rest of the app practices.
3. On completion, funds land in/leave the Rinde balance exactly like a
   crypto Arrive/Send-out, including productive-balance routing.

## 8.5 Shares (locked 2026-12-27)

`/shares`, in the sidebar and the command palette. Three cards, in the order a
person needs them.

1. **What you hold.** The holding as one number with its unit beside it, the way
   Home writes the balance, so the two read as the same money in two forms. Then
   three facts about the price side by side: what the holding is worth now, what
   it sells for, what it costs to buy. Under them, the disclosure, which comes
   from the API with the numbers.
2. **Buy.** An amount in XLM, a PIN, a button.
3. **Pay someone out of it.** An address, the amount **they receive**, a memo, a
   PIN.

The third card is the product's argument in a form a person can press, and the
decision that matters is whose number is on screen. A person means "send them
fifty", not "sell five and a bit of a share", so the field is what the other
person receives. What it cost comes back after the fact, read off the ledger
rather than from the quote, because only the fill is true. Before signing, the
card shows the ceiling, worked out the same way the server works it out.

Copy stays off the warning. The share is a thing Rinde minted with nothing
behind it, and that sentence sits with the balance, not in a footer. It is one
sentence, from the server, and no screen may render the number without it.

## 9. Wallet / Chains detail (for the user who does want to drill in)

- List of chain addresses Rinde manages for this account (Stellar now,
  others as they ship) — read-only detail, not a "manage your own keys"
  screen, since this is custodial by design (see `CONTEXT.md` §6).
- Export/statement option for the power user who wants proof of on-chain
  activity (links to Stellar explorer with real tx hashes).

## 10. Security & Settings

- Login management (Google-linked or email/password), session list ("sign
  out everywhere"), notification preferences.
- **Wallet PIN/biometric management** — change PIN, re-register biometric,
  explicitly separate from login settings above (see `SECURITY.md` §2.3) —
  don't let the UI blur these into one "security" toggle, the user should
  understand they're two different locks.
- **Plain-language custody explainer** — what "Rinde holds your keys"
  actually means, written honestly (not buried legal text) — this matters
  for trust in a custodial product.
- Handle management (change handle, if allowed).

## 11. Developer / Agent portal (secondary surface, not primary nav for MVP)

- API key creation + scoping (ties into Leash — an API key *is* a Leash
  grant under the hood, see `DEV_TOOLS.md`).
- Docs links (REST API reference, MCP server connection info, SDK).
- Usage dashboard (calls made, volume) — phase 2, not MVP-critical.

## 12. Screen build priority (maps to `PLAN.md` phases)

1. Landing → Onboarding → Home (empty state) — must exist before anything
   else is demoable.
2. Send, Leash, Pledge, Split screens — core product.
3. Arrive flow + arrival tracker — the hard, high-value piece.
4. Security/Settings, Wallet detail — needed for a trustworthy demo, lower
   build complexity.
5. Developer/Agent portal — can be minimal (even just API-key creation +
   static docs) for hackathon submission; full dashboard is post-hackathon.
