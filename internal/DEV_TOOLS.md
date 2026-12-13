# Rinde — Developer & Agent Tooling

Status: **Draft v1 — 2026-12-13.** Answers "which developer tools are we
building" directly. Priority order below is deliberate — don't build these
in a different order without updating the reasoning here.

## 1. Why this matters beyond "nice to have"

- The hackathon's own tag list includes **AI Agents** alongside DeFi/
  Payments/Stablecoins. A real, working agent-payment surface is a direct
  Innovation-score lever, not a side project.
- Gloam (the closest competitor researched — see `CONTEXT.md`) already
  ships a public SDK and an MCP server specifically so agents can pay over
  x402 without exposing their treasury. Not having an equivalent developer
  surface would be a visible gap against the most relevant comparison point.
- FLOAT's own Leash primitive is *already* shaped like an API key with a
  spending cap — the natural extension is to let that "key" literally be a
  developer/agent credential, not just a human-to-human social feature.
- Long-term business model item #3 in `PRD.md` §8 (developer/agent API
  usage fees) depends on there being a real API/SDK/MCP surface to monetize
  later — building it now is also laying that revenue groundwork.

## 2. What we're building, in priority order

### 2.1 Public REST API (v0 — minimal, ships with MVP)

Surface, not exhaustive:
- `POST /v0/leashes` — create a capped, time-limited spending allowance
  (this is how a developer/agent gets a spendable credential — a Leash
  grant *is* the API key, scoped by the same on-chain `token approve` cap
  as a human-to-human Leash).
- `POST /v0/payments` — send a payment, authenticated via a Leash-scoped
  API key, capped by that Leash's remaining allowance.
- `GET /v0/accounts/:handle/balance` — read a (public, opt-in) balance or
  payment-request amount, not a full private statement.
- `POST /v0/webhooks` — subscribe to payment/arrival events.
- Auth: API keys are literally Leash grants (see above) — one mental model
  for both humans and agents, instead of inventing a parallel permissions
  system.

### 2.2 Rinde MCP server (v0 — ships alongside the REST API, not after)

An MCP server so an AI agent can hold and spend a Rinde-issued Leash
directly, the same way Gloam's MCP server lets agents pay over x402 without
touching raw keys. Tools exposed:
- `check_balance` — read the agent's own Leash-scoped spendable balance.
- `send_payment` — send up to the Leash's remaining cap.
- `request_payment` — generate a payment request (e.g. for x402/MPP-style
  "pay to continue" flows) another agent or service can fulfill.
- `create_sub_leash` *(stretch, phase 2)* — an agent with a Leash can grant
  a smaller sub-allowance to another agent it orchestrates, same on-chain
  cap enforcement cascading down.

This directly reuses `rinde-leash`'s on-chain enforcement — the MCP server
is a thin, trusted translation layer over the same REST API, not a separate
custody or permission system to secure independently.

### 2.3 TypeScript SDK (v1 — fast-follow, not MVP-blocking)

A thin wrapper over the REST API (`@rinde/sdk` or similar), mirroring
FLOAT's own developer-facing pattern. Ships once the REST API shape is
stable — building this before the API stabilizes just means rewriting it.

### 2.4 CLI (deprioritized — build only if time allows)

A `rinde` CLI that can pay a Leash-scoped endpoint from the command line is
a real "mild" idea pattern the hackathon resources called out, but it's
lower-value than the MCP server for this specific product (agents are the
more natural consumer of Rinde's developer surface than human CLI users,
given the Leash-as-credential model). Don't prioritize this over 2.1/2.2.

## 3. What we're explicitly NOT building (for now)

- **x402 facilitator integration** — MPP already covers the one-off/
  streaming payment pattern without needing a facilitator (see hackathon
  research in `CONTEXT.md` §9 resource map); don't add x402 complexity
  unless a real integration partner specifically needs it.
- **A general-purpose agent registry/marketplace** — explicitly flagged as
  an "already overdone" idea pattern in the hackathon's own resource notes;
  skip it.
- **Full usage-billing dashboard** — phase 2/post-hackathon per `PLAN.md`
  Phase 5 and `ROADMAP.md`; the MVP developer surface just needs to work
  and be demoable, not be monetization-ready on day one.

## 4. Build sequencing (ties to `PLAN.md`/`ROADMAP.md`)

The developer tooling track runs **alongside** the main product phases, not
before or strictly after — `rinde-leash` (Phase 1) is the shared dependency
both the human Leash UI and the developer API/MCP surface need, so once
that contract exists, the REST API (2.1) and MCP server (2.2) can be built
in parallel with Phase 2/3 work, by whichever agent/session has capacity.
This is explicitly called out in `ROADMAP.md`'s "Dev tooling track" section
so it doesn't get silently dropped while attention is on the liquidation
router.
