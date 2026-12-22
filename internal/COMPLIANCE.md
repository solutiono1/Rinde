# Compliance, 2026-12-17

The ten point pass, run against the build as it actually is. Each point says
what was found, what was done, and what is still open. Nothing here is legal
advice, and none of it has been reviewed by a lawyer.

The pages are `/terms`, `/privacy` and `/cookies`. They are versioned by the
string in `server/src/consent.ts`. Changing any of them in a way that matters
means changing that string on the same day, which makes every older agreement
visibly older rather than quietly standing in for the new one.

## 1. Unsupported claims, removed

Everything the marketing copy claimed was checked against the code. Six rows of
them were wrong and are gone.

| Claimed | True |
|---|---|
| "Custody runs on threshold signatures. No single machine ever holds a whole private key." | The key is generated on our own server and encrypted there with a master key held by the same server. The copy now says that, and names splitting it as the work before mainnet. |
| "cash, crypto or tokenized stocks from any chain" | Stablecoins on Solana, Ethereum, Base and Polygon, and XLM on Stellar. No tokenized stocks, no Robinhood Chain, no Arbitrum, no Avalanche. |
| "your PIN or biometric every time" | PIN only. The Face ID button on the PIN screen opened the PIN form and nothing else; it is gone, and so is the disabled "Re-register biometric" button in Settings. |
| "sits in a tokenized money market fund and earns" | BENJI is not switched on: its issuer has to authorize every holder. Balances go to Blend, a lending pool, and testnet runs on a stand-in contract. |
| "Any chain, one account" (photo rail) | Four chains in. |
| "One balance, every chain" (landing headline), "Bring value from any chain", "Any chain in, one balance out." (onboarding aside), "send to it, from any chain" (Receive) | Four chains, named. Every one of these now counts them or drops the claim. |

The rate is shown live and never promised, which was already true and is now
said in the FAQ as well.

## 2. Third party SDKs, audited

Every runtime dependency, what it does, and whether it can reach the network.

**Server.** `hono` and `@hono/node-server` (HTTP, no outbound), `pg`
(Postgres, our own), `zod` (validation, none), `hash-wasm` (Argon2id for
passwords and PINs, none), `bs58` (Solana address encoding, none),
`@stellar/stellar-sdk` (Horizon and Soroban RPC), `viem` (EVM RPC reads).

**Browser.** `react`, `react-dom`, `react-router-dom`, `lucide-react` (icons,
bundled as SVG), `motion` (animation), `qrcode.react` (drawn locally),
`@tanstack/react-query`, `lossless-json`, and the scaffold packages
`@stellar-scaffold/app-lib` and `@theahaco/contract-explorer`, which are used
by `/debug` only. None of them call out on their own.

**Where the browser actually sends anything:** our own API, Google Fonts for
the two typefaces, and `soroban-testnet.stellar.org` from the debug screen.
That is the whole list, and it was read off the source rather than assumed.

**Where the server calls out:** Horizon and Soroban RPC (Stellar), public RPC
endpoints on Ethereum Sepolia, Base Sepolia, Polygon Amoy and Solana devnet,
`api.moonpay.com` and `sell-sandbox.moonpay.com` for cash out, Google for
sign in, Resend for the one transactional email, Circle's Iris sandbox for
CCTP attestations, and Franklin Templeton's stellar.toml for the BENJI asset.

From 2026-12-22 three of those are written to as well as read. The Ethereum
Sepolia, Base Sepolia and Polygon Amoy endpoints now receive signed
transactions, because the cross-chain legs burn USDC on the source chain. What
goes to them is a signed transaction and nothing else: no account id, no
email, no handle. A public endpoint sees the door address, which is on the
chain anyway, and its own IP log, which is the same thing every RPC call has
always given it.

**No analytics of any kind.** No Google Analytics, no pixel, no session
recording, no error reporter. There is no third party script tag on any page.

## 3. Form consent

Signing up now carries `acceptedTerms` and `ageConfirmed`, both of which the
server requires: `z.literal(true)`, not a boolean, so a missing or false value
is a refusal with a sentence rather than a silent default. The form has one
tick covering both, unticked, and the Google button refuses until it is
ticked too.

Google is the harder half, because the account does not exist until after the
redirect. The tick rides to Google as `consent=1`, is stored on the OAuth
state row (migration 009), and comes back on the callback. A Google address
nobody here has, arriving without it, creates no account: the person lands on
`/signup` to agree first. Linking Google to an account that already exists
needs no new consent, because they agreed when they signed up.

What is recorded: the timestamp, the version string, and the age confirmation,
on the account row.

## 4. Cookie consent banner

`components/ui/CookieNotice.tsx`, on every page until it is read.

It does not pretend to ask permission for something already done. Rinde sets
exactly one cookie, the session, and it is strictly necessary: without it
nobody can be signed in at all. So the notice says what is set, links to the
cookie page, and remembers that it has been read. If anything non essential is
ever added, this is where the real choice goes, and nothing may be set before
somebody says yes.

## 5. Terms of use

`/terms`, rewritten. The old one said there was no server, no accounts and
nothing stored, which was true when it was written in step 0 and became false
the moment step 1 shipped. The new one covers what Rinde is and is not, who
may use it, what custody means in this build, the unaudited contracts,
availability, liability and contact.

## 6. Unsubscribe

One function sends mail now, and it refuses a news mail that has nobody to
unsubscribe. Account mail (confirming an address) carries a footer saying who
sent it and why it arrived. News mail carries a one click link and the
`List-Unsubscribe` and `List-Unsubscribe-Post` headers, so a mail client can
offer the button itself.

The link goes to the API, not the app: `GET /email/unsubscribe?token=` with no
session, because asking somebody to sign in before they can stop mail they
never wanted is the pattern the rule exists to stop. It answers with a plain
page that works with no styles and no script. `POST` works too, for one click.

Only the hash of the token is stored. News is off until somebody turns it on,
in Settings, and a missing row is not consent.

## 7. Deletion requests

`DELETE /v1/me`, behind the PIN like anything else that cannot be undone, with
a button in Settings.

It removes the account and everything that cascades from it: sessions, the
PIN, the encrypted keys, arrival jobs, cash outs, mail preferences, OAuth
links, the signing log. The handle is released by hand, because its foreign
key sets null on delete and would otherwise leave a name taken by nobody.

It refuses while money is on chain, naming the amount, because deleting
destroys the key and nobody could reach it afterwards.

What is kept is one row in `deletion_requests`: an opaque account reference, a
timestamp and an outcome, with no name, address or email in it. Refusals are
recorded too, so a blocked request is not invisible.

## 8. Age

18 and over, confirmed at signup, stored as its own timestamp rather than
folded into the terms tick. Said on `/terms` and `/privacy`, with a line about
what to do if a child has made an account.

## 9. Cookie policy

`/cookies`, with the one cookie set out in full: name, what it holds, HttpOnly,
SameSite=Lax, Secure in production, seven days, and why it is strictly
necessary. Underneath it, a table of every local storage key the product
writes, what each is for and how long it lasts. Then what is not set, and
which third parties the browser contacts.

## 10. Fake reviews

There are none, and there never were. The landing page carries no
testimonials, no star ratings, no customer logos and no "trusted by" band. The
only quotes on the site are the product's own copy. Checked by reading every
marketing component rather than by memory.

## Retention, closed the same day

The first version of this page left the signing log keeping IP addresses
forever with nothing written down about it, and `sweepExpired` in
`sessions.ts` was never called from anywhere, so the thirty day line in the
code was a comment rather than a behaviour.

`server/src/retention.ts` now holds both periods and runs them. A session row
goes thirty days after it expires or is revoked, carrying its IP address and
browser string with it. A signing row goes after 180 days. The sweep runs at
boot and every six hours, on unless `RETENTION_SWEEP` is "off", because a
retention period nobody enforces is a sentence in a policy and not a fact
about the database. The deletion record is deliberately left alone: it names
nobody and it is the only evidence a request was honoured.

`/privacy` says both numbers under "How long we hold it", and names the
session row under "What we hold", which it did not before. Four tests in
`server/test/retention.test.ts` hold the two apart: a row one day inside each
window stays, a row one day past it goes, a revoked session survives until
the grace period runs out, and a 900 day old deletion record is untouched.

## Changed after the pass, on purpose

The orange testnet badge is gone from the product, and so are the three
buttons that wore it: "Fill with demo data" on Home, "Simulate an incoming
payment" on Receive and "Reset demo" in Settings. `simulateFunding` went with
them, having no other caller.

The in app note that said "No server. Demo data." when the API does not
answer was removed too, at the owner's direction, after a step where it was
made quiet rather than orange. The consequence is worth writing down rather
than discovering later: when the API is down the app still falls back to its
own demo balances and history, and from 2026-12-22 nothing on those screens
says so. The disclosures that remain are the marketing footer, which says
this is a testnet build where no real money moves, and the Settings custody
card, which says the balance above is test money. Neither is on the Home or
Wallet screen, so a person looking at a demo balance there has nothing
telling them it is not real. Putting a line back, somewhere quieter than the
top bar, is the obvious fix if that ever matters.

## Still open

- None of this has been reviewed by a lawyer.
- There is no data export. Deletion is built; "give me a copy" is not.
- `/privacy` names Resend, Google, MoonPay and the public RPC endpoints, but
  there is no data processing agreement with any of them.
