# Rinde Legal & Compliance Checklist

Ten binding pre-launch requirements. No Rinde surface ships to a public (non-testnet)
audience until every box below is ticked, with the evidence line filled in.

Status legend: `OPEN` = not started · `FOUND` = defect confirmed in current build · `DONE` = fixed and verified.

> This is a product-hygiene checklist, not legal advice. A money product touching
> custody and yield needs a qualified lawyer in the relevant jurisdictions before
> taking real customer funds. Items 1, 2 and 8 are the ones most likely to need one.

---

## 1. Remove unsupported claims — `FOUND`

Confirmed in the current build (`app/app/src/pages/Landing.tsx`):

| Claim | Problem | Fix |
|---|---|---|
| "Rinde is a multichain **neobank**" | "Neobank" implies a banking licence or a licensed partner bank. Rinde has neither. In several jurisdictions the word is restricted. | Use "money app", "multichain wallet", or "spending and savings account". Never "bank" or "neobank". |
| "always yielding" / "never stops earning" | Absolute guarantees about investment return. Yield on a tokenised money-market fund is variable and can be zero. | "designed to earn while it sits", with rate variability stated adjacent. |
| "one balance that never stops earning" | Same. | Same. |

Rules going forward:
- Banned words in product copy: **bank, neobank, guaranteed, always, never, insured, risk-free, instant, safe**.
- Any yield figure shown in UI must carry the source fund, the as-of date, and "rate varies".
- Any "fastest/cheapest/best" claim needs a cited, dated benchmark or it does not ship.

**Evidence:** _(fill on completion)_

---

## 2. Audit third-party SDKs — `FOUND`

The wallet-kit dependency (`@creit.tech/stellar-wallets-kit`) pulls a very large transitive
tree into the client: Trezor, Ledger, WalletConnect, Coinbase, Reown/AppKit, NEAR, Safe,
Solana, Cardano. Every one of these is third-party code running in the page where users
handle money.

Required before public launch:
- [ ] Produce a full dependency inventory (`npm ls --all > internal/sbom.txt`).
- [ ] For each SDK that is *shipped to the browser*, record: what it is, why it is needed, what it sends off-device.
- [ ] Remove every wallet adapter for a chain Rinde does not actually support at launch. This is the single biggest reduction available.
- [ ] Run `npm audit` and resolve everything at high or critical.
- [ ] Pin versions and enable Dependabot or equivalent.
- [ ] Re-run before each release; a new transitive SDK is a new data-sharing relationship.

Note: 14 animation/graphics libraries were separately source-audited on 2026-12-14 and
cleared (no install hooks, no exfiltration, no obfuscated code). That audit does **not**
cover the wallet tree above, which remains the open exposure.

**Evidence:** _(fill on completion)_

---

## 3. Check form consent — `OPEN`

Every form that collects data needs explicit, unbundled consent.

- [ ] Sign-up: an **unticked** checkbox linking to Terms and Privacy. No pre-ticked boxes.
- [ ] Marketing opt-in must be **separate** from the Terms acceptance — never one combined checkbox.
- [ ] Record what was consented to, the version of the document, and the timestamp.
- [ ] Do not collect any field the product does not currently use.

**Evidence:** _(fill on completion)_

---

## 4. Add cookie consent banner — `OPEN`

- [ ] Banner appears before any non-essential cookie or tracker is set.
- [ ] "Reject all" is as prominent and as few clicks as "Accept all".
- [ ] Granular categories: essential / analytics / marketing.
- [ ] Choice is stored and re-presentable; user can change it later from Settings.
- [ ] Nothing analytics-related fires until consent is given.

**Evidence:** _(fill on completion)_

---

## 5. Create Terms of Service — `FOUND`

**Defect confirmed:** `app/app/src/components/layout/MarketingLayout.tsx:32` — the footer
"Terms" link is `href="#legal"`, which goes nowhere. A dead legal link is worse than none.

- [ ] Write Terms covering: custody model, who holds keys, yield variability, fees, suspension/termination, dispute resolution, governing law.
- [ ] Publish at a real route (`/terms`).
- [ ] Fix the footer link.
- [ ] Version and date the document.

**Evidence:** _(fill on completion)_

---

## 6. Add unsubscribe link in emails — `OPEN`

Applies the moment Rinde sends its first email.

- [ ] One-click unsubscribe in the footer of every marketing email.
- [ ] `List-Unsubscribe` header set.
- [ ] Unsubscribes honoured within 24h and never silently reversed.
- [ ] Transactional email (receipts, security alerts) kept on a separate stream from marketing.

**Evidence:** _(fill on completion)_

---

## 7. Handle data deletion requests — `OPEN`

- [ ] A documented route for a user to request deletion (in-app Settings, plus an email address).
- [ ] Deletion propagates to every store: primary DB, analytics, logs, backups, and third-party processors.
- [ ] Define and document what is retained for legal/AML reasons, for how long, and why.
- [ ] Respond within 30 days.
- [ ] Deleting an account must not silently strand custodied funds — define the withdrawal-first flow.

**Evidence:** _(fill on completion)_

---

## 8. Require age consent — `OPEN`

- [ ] Age gate at sign-up. Rinde is a financial product: **18+**, not 13+.
- [ ] Record the attestation with the consent log from item 3.
- [ ] State the minimum age in the Terms and in the privacy policy.
- [ ] Do not knowingly process children's data at all; if detected, delete and close the account.

**Evidence:** _(fill on completion)_

---

## 9. Create cookie policy — `FOUND`

**Defect confirmed:** same file, line 33 — the "Privacy" footer link is also `href="#legal"`.

- [ ] Publish a privacy policy at `/privacy` and a cookie policy at `/cookies` (or a clearly labelled section).
- [ ] Enumerate every cookie: name, purpose, duration, first- or third-party.
- [ ] Keep it in step with whatever the consent banner in item 4 actually controls.
- [ ] Fix the footer link.

**Evidence:** _(fill on completion)_

---

## 10. Remove fake reviews — `OPEN` (currently clean)

No testimonials, logos, user counts or review content exist in the build today. Keep it that way
until each one is real.

- [ ] No testimonial ships without a named, consenting, real person.
- [ ] No company logo ships without a signed agreement or a live account.
- [ ] No user/volume/TVL number ships without a query behind it and an as-of date.
- [ ] No fabricated star ratings or review counts, ever — including as placeholders in a demo.

Note: placeholder social proof added "just for the hackathon demo" is exactly the thing this
item exists to prevent. If it is not real, it does not go on screen.

**Evidence:** _(fill on completion)_

---

## Gate

| Item | Status |
|---|---|
| 1. Unsupported claims | `FOUND` |
| 2. Third-party SDKs | `FOUND` |
| 3. Form consent | `OPEN` |
| 4. Cookie banner | `OPEN` |
| 5. Terms of Service | `FOUND` |
| 6. Email unsubscribe | `OPEN` |
| 7. Data deletion | `OPEN` |
| 8. Age consent | `OPEN` |
| 9. Cookie/privacy policy | `FOUND` |
| 10. Fake reviews | `OPEN` (clean) |

Four confirmed defects in the current build. Items 1, 5 and 9 are cheap and should be
fixed in the next UI pass. Item 2 needs a dedicated session.
