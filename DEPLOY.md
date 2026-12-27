# Deploying Rinde

Two things deploy separately: the API on Fly, and the site on Vercel. Both
have to be run from your own machine. The cloud session has no Fly
credentials, and the Vercel account connected to it cannot see the `rinde`
project.

Everything below was read out of this repo rather than remembered.

---

## Before you start

The branch to deploy is `claude/borrow-to-spend`. It holds every Critical,
High and Medium fix. `main` is behind it and is not what you want.

**Never change `CUSTODY_MASTER_KEY`.** Every account's signing key in the
database is encrypted with it. A new value does not rotate them, it orphans
them, and those accounts can never sign again.

---

## Part 1. The API, on Fly

### 1.1 Get the code

```
cd /mnt/c/Users/USER/Rinde
git checkout claude/borrow-to-spend
git pull
```

Confirm you have it. The newest commit should be about the deploy guide:

```
git log --oneline -3
```

### 1.2 Check what secrets the machine already has

```
cd server
fly secrets list
```

`DATABASE_URL` and `CUSTODY_MASTER_KEY` must both be there. They are, if the
app has ever created an account. If either is missing the server will not
start, and the second one must never be changed.

These are optional and simply turn features on. Anything not set degrades
quietly rather than crashing:

| Secret | What it turns on |
|---|---|
| `RESEND_API_KEY` | verification and notification email |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | sign in with Google |
| `MOONPAY_PUBLISHABLE_KEY`, `MOONPAY_SECRET_KEY`, `MOONPAY_WEBHOOK_KEY` | cashing out |
| `TURNKEY_ORGANIZATION_ID`, `TURNKEY_API_PUBLIC_KEY`, `TURNKEY_API_PRIVATE_KEY` | real custody instead of the local one |

If you add Google, its redirect URI has to be exactly
`https://rinde-api.fly.dev/v1/auth/google/callback`.

Set them like this, never by pasting them into a chat:

```
fly secrets set RESEND_API_KEY=xxxxx
```

### 1.3 Deploy

```
fly deploy --remote-only --no-cache
```

`--remote-only` builds on Fly's builder, so Docker does not have to be
running locally. `--no-cache` is there because the deploy on the 26th at
07:56 came back with every layer `CACHED`: it ran from a checkout that had
not been pulled, so Docker correctly saw no change and shipped the old code.
Pulling first is the real fix; `--no-cache` makes sure of it.

Watch for `1 desired, 1 placed, 1 healthy` at the end. The health check hits
`/v1/health` every 30 seconds, so a bad deploy shows up quickly.

### 1.4 The migration

Nothing to run. The server applies migrations as it boots, so
`011_fund_flows.sql` goes on with the deploy. It takes a Postgres advisory
lock first, so two machines starting at once cannot both try.

If you want to see it, the boot log says how many ran:

```
fly logs
```

Look for `schema up to date, 11 migration(s)`.

### 1.5 Prove it landed

```
curl -si https://rinde-api.fly.dev/v1/health | grep -i "x-frame-options\|strict-transport"
```

**Two lines back means the new build is live.** Nothing back means it is
not, and the deploy did not take. That is exactly how I know the current
machine is still running the old code.

Then check the site is allowed to talk to it:

```
curl -si -X OPTIONS https://rinde-api.fly.dev/v1/auth/login -H "origin: https://rinde-virid.vercel.app" -H "access-control-request-method: POST" | grep -i "access-control-allow-origin"
```

One line back naming the site. Nothing back is the old build again.

---

## Part 2. The site, on Vercel

The project's build settings live in `app/vercel.json`, so the Vercel
project's **Root Directory must be `app`**. Build command
`npm run build --workspace app`, output `app/dist`.

### 2.1 The one environment variable that is not optional

`PUBLIC_API_URL` must be set in the Vercel project, for Production, to:

```
https://rinde-api.fly.dev
```

The vite config throws if it is missing, so a build without it fails rather
than shipping a site that points nowhere.

### 2.2 Deploy

If the project deploys from git, its production branch is what ships, and
that is not `claude/borrow-to-spend`. Two choices.

**Either** deploy straight from the machine, which needs no merge:

```
cd /mnt/c/Users/USER/Rinde/app
vercel --prod
```

**Or** merge the branch into `main` first and let git deploy it. That is
your call to make, not mine, and the branch is waiting for your review.

### 2.3 Prove it landed

Open `https://rinde-virid.vercel.app` and check three things that only exist
in the new build:

1. The Earn screen says **Earned with Rinde** with a figure, not just
   "Earned since your last move".
2. The loan panel has a **Clear it** button next to Pay back.
3. The Legal page has a **Borrowing against your balance** section.

---

## Re-seeding the test share, if its market ever dries up

The share at `/shares` trades against an order book a script put there. The
order book is not infinite: enough sales eat the bids, and then spending the
share refuses with "there is nobody bidding for the share right now". Nothing is
broken when that happens, and a judge reading the screen gets a plain sentence
rather than a stack trace, but the demonstration stops working.

To stand up a fresh asset and a fresh book:

```bash
node server/scripts/issue-stock.mjs
```

It funds an issuer and a market maker from friendbot, mints the supply, locks
the issuer so no more can ever be minted, and posts both sides of the book. It
prints two values at the end. Set them on the API and redeploy:

```bash
fly secrets set RINDE_STOCK_CODE=RAAPL RINDE_STOCK_ISSUER=G...
```

Both have defaults in `server/src/stocks.ts`, which is why the deployed API
works today without either being set. Setting them is how you point at a new
issuer after re-running the script.

The maker's secret key is printed too. It is not needed by the server and must
not go in the repository or into Fly: the server only ever reads the asset code
and the issuer's public key. Keep it only if you intend to top the book up by
hand later, and keep it outside the tree.

## Redeploying the confidential token suite

The privacy contracts are OpenZeppelin's, built from source rather than vendored,
so nothing in this repository rebuilds them. The addresses in the README are a
deployment that already exists and does not need repeating. To stand up a fresh
one, for another asset or another network:

```bash
rustup target add wasm32v1-none
git clone --depth 1 https://github.com/OpenZeppelin/stellar-contracts.git
cd stellar-contracts

for example in verifier auditor allowlist-policy compliant-token factory; do
    stellar contract build --package confidential-$example-example
done
```

Then follow `examples/confidential/README.md` in that repository, which is the
authoritative order: deploy the verifier, register the seven verification keys
from `packages/confidential/circuits/vks` as `.vk.bin` (not `.vk.json`), deploy
the auditor and register a key, upload both wasms and deploy the factory, then
`deploy_allowlist_and_token`.

Two deviations we made, both deliberate:

- The underlying asset is `RAAPL`, through its Stellar Asset Contract, rather
  than the guide's throwaway `CONF` token. `sac_passthrough` needs a SAC, and
  deploying one for an asset is permissionless, so a locked issuer is no
  obstacle.
- Every identity is prefixed `conf` to keep it clear of the keys the rest of the
  project uses.

The example auditor key has `1` as its secret, so anyone can decrypt the auditor
ciphertexts. Acceptable for a testnet demonstration and nowhere else: generate a
real auditor keypair and register its public key before going further.

## What changed on chain

Two contracts were rebuilt and redeployed to testnet. Both ids are already
in `fly.toml`, `server/src/contracts/ids.ts` and
`app/app/src/lib/contracts.ts`, so there is nothing to set by hand.

- leash `CAIZV56WESZPYOBYCAE4736LZJ72NUK6SASULGM6J467CZZCYFGDUYLK`
- fund stand-in `CC4X7FS5HDXCDSGNR7SHNAHAADIY7DEAQ3JJT2IAMSIG4BF2BXGLNRNK`

The stand-in is no longer a venue. `FUND_VENUE` is `blend`, and a production
build refuses to start on anything else.

---

## If it goes wrong

| What you see | What it means |
|---|---|
| Health check never goes healthy | Read `fly logs`. A missing `DATABASE_URL` stops the boot with a sentence saying so. |
| `FUND_VENUE is "rinde-fund"` on boot | The stand-in is not a venue in production. Set `FUND_VENUE=blend`. |
| Health returns 200 but no security headers | The old build. Pull, then deploy with `--no-cache`. |
| Vercel build fails on PUBLIC_API_URL | The variable is not set for Production. |
| Vercel build fails on `Cannot find module '@rolldown/binding-linux-x64-gnu'` | Vercel restored a stale `node_modules` from its build cache and `npm install` mutated it in place, hitting npm's optional dependency bug. The install command clears `node_modules` first for this reason. Do not simplify it back to a bare `npm install`. |

Rolling back the API is one command:

```
fly releases
fly deploy --image <the image from the release before this one>
```
