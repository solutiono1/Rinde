# Deploying what is on `claude/borrow-to-spend`

The live API at `https://rinde-api.fly.dev` is still running the build from
before the Critical, High and Medium fixes. A check against it right now
returns 200 with none of the security headers, which is how you can tell.

Neither deploy can be run from the cloud session: the Fly CLI there has no
credentials, and the Vercel account connected to it lists no projects, so it
cannot see `rinde`. Both have to be run from your own machine.

## 1. The API, on Fly

```
cd /mnt/c/Users/USER/Rinde
git checkout claude/borrow-to-spend
git pull
```

```
cd server
fly deploy --remote-only --no-cache
```

`--no-cache` matters. The deploy on the 26th at 07:56 came back with every
Docker layer `CACHED`, which is why none of the fixes reached the machine.

The migrations run as the server boots, so `011_fund_flows.sql` is applied
by the deploy itself. It takes an advisory lock first, so two machines
starting at once cannot both run it.

## 2. Check it landed

```
curl -si https://rinde-api.fly.dev/v1/health | grep -i "x-frame-options\|strict-transport"
```

Two lines back means the new build is live. Nothing back means it is not.

## 3. The site, on Vercel

Redeploy the frontend from whichever account owns the `rinde` project, so it
picks up the Earn screen's earned figure, the Clear it button, the borrowing
section in Legal and the contrast fixes.

## What changed on chain

Two contracts were rebuilt and redeployed to testnet. Both ids are already in
`fly.toml`, `src/contracts/ids.ts` and `app/app/src/lib/contracts.ts`.

- leash `CAIZV56WESZPYOBYCAE4736LZJ72NUK6SASULGM6J467CZZCYFGDUYLK`
- fund stand-in `CC4X7FS5HDXCDSGNR7SHNAHAADIY7DEAQ3JJT2IAMSIG4BF2BXGLNRNK`

The stand-in is not a venue any more. `FUND_VENUE` is `blend` and a
production build refuses to start on anything else.

## Still to supply, as secrets, never in chat

`fly secrets set` on `rinde-api`: Resend, Turnkey, MoonPay, and Google OAuth
with the redirect URI `https://rinde-api.fly.dev/v1/auth/google/callback`.
Email verification links and the card flows stay off until those are set.
