# Rinde API

Accounts, handles and sessions. The half of Rinde that is not the browser and
not the chain.

It holds identity and nothing else. No balance, no key, no address: money is on
Stellar and keys are with the custodian, and this service never sees either.
That line is in the schema on purpose, so it stays true.

## What is here

| Piece | File | What it is |
|---|---|---|
| Schema | `migrations/` | accounts, handles, sessions, Google links, rate limits |
| Accounts | `src/accounts.ts` | create, look up, Argon2id passwords |
| Handles | `src/handles.ts` | the registry, claiming, suggestions |
| Sessions | `src/sessions.ts` | issue, read, rotate, revoke, the cookie |
| Google | `src/oauth/google.ts` | authorization code flow with PKCE |
| Rate limits | `src/lib/rate-limit.ts` | fixed window counters, in the database |
| Email | `src/lib/email.ts` | verification tokens, Resend when configured |
| HTTP | `src/app.ts` | Hono app, runs on Node now and Workers later |

## Running it

You need a Postgres. Either works.

**Hosted, nothing to install.** Make a free project at neon.tech or
supabase.com and copy the connection string it gives you.

**Local, with Docker.**

```bash
docker compose up -d
```

**Local, on Windows without Docker.** Windows has no apt, and Docker Desktop
is a large install for one database. If you have WSL, put Postgres there and
leave everything else on Windows: the repository, Node and Vite do not move,
and the only thing that crosses is a connection to 127.0.0.1:5432. In an
Ubuntu tab:

```bash
sudo apt install -y postgresql
```

```bash
sudo service postgresql start
```

```bash
sudo -u postgres psql -c "create role rinde login password 'rinde';" -c "create database rinde_dev owner rinde;"
```

WSL does not keep the service running between sessions, so the start line is
needed each time you open that tab. Without WSL, postgresql.org offers a zip
of the Windows binaries with no installer and no administrator rights:
`initdb -D C:\pgsql\data -U postgres -W`, then `pg_ctl -D C:\pgsql\data
start`, then the same two SQL statements.

Then, from this folder:

```bash
npm install
```

```bash
cp .env.example .env
```

All three give the database that `.env.example` already points at, so there
is nothing to edit. A hosted one needs its connection string in
`DATABASE_URL`. Then:

```bash
npm run dev
```

Migrations run at boot, so the first start creates the schema. The API answers
on http://localhost:8787.

On Windows PowerShell, `cp` is `copy` and the commands run one at a time;
PowerShell 5.1 has no `&&`.

## Checking it works

```bash
curl http://localhost:8787/v1/health
```

```bash
curl http://localhost:8787/v1/handles/yourname
```

## Tests

They run against a real Postgres, not a fake. The unique index and the
transaction behaviour are the whole point of this layer, and neither is real
anywhere else.

```bash
createdb rinde_test
```

```bash
DATABASE_URL=postgres://rinde@127.0.0.1:5432/rinde_test npm test
```

## Endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/v1/health` | database reachable, Google configured |
| GET | `/v1/handles/:handle` | free, taken, reserved or invalid, with suggestions |
| POST | `/v1/auth/signup` | email and password, issues the session |
| POST | `/v1/auth/login` | email and password, issues the session |
| POST | `/v1/auth/logout` | revokes this session, clears the cookie |
| POST | `/v1/auth/logout-all` | revokes every session on the account |
| POST | `/v1/auth/verify` | spends an email verification token |
| GET | `/v1/auth/google` | redirects to Google |
| GET | `/v1/auth/google/callback` | Google sends the person back here |
| GET | `/v1/me` | the account behind the cookie, and its handle |
| PATCH | `/v1/me` | change the display name |
| POST | `/v1/me/handle` | claim the handle |
| GET | `/v1/custody/account` | the account's Stellar address, made and funded on first ask |
| GET | `/v1/custody/pin` | whether a PIN is set |
| POST | `/v1/custody/pin` | set it, once |
| PUT | `/v1/custody/pin` | change it, with the old one |
| POST | `/v1/custody/pin/verify` | confirm the PIN for one exact action, and get a grant |
| POST | `/v1/custody/pay` | send XLM, spending that grant |
| GET | `/v1/custody/log` | what has signed, or tried to |
| GET | `/v1/fund` | what is earning, at what rate, split into the venue's and Rinde's, with every venue listed |
| POST | `/v1/fund/sweep` | put idle cash to work. No PIN, and `src/fund/sweep.ts` says why |
| POST | `/v1/fund/deposit` | deposit a chosen amount, spending a grant |
| POST | `/v1/fund/redeem` | take a chosen amount back to cash, spending a grant |
| PATCH | `/v1/fund/settings` | how much cash stays back, and the smallest amount worth moving |
| DELETE | `/v1/fund/settings` | back to Rinde's numbers |
| GET | `/v1/arrivals` | the tracker: real rows out of `arrival_jobs`, with a stage a person can read |
| GET | `/v1/arrivals/doors` | one address per chain, made on first ask, and what the corridor still owes |
| POST | `/v1/arrivals/check` | ask every chain what landed, now, then move whatever was found |
| GET | `/v1/offramp` | whether cashing out works here, MoonPay's limits, and past sales |
| GET | `/v1/offramp/:id` | one cash out |
| POST | `/v1/offramp/start` | open a sale, and get the signed MoonPay URL |
| POST | `/v1/offramp/:id/deposit-address` | what MoonPay put on the redirect |
| POST | `/v1/offramp/:id/deposit` | send MoonPay the XLM, spending a grant |
| POST | `/webhooks/moonpay` | MoonPay's callbacks. Outside `/v1`, and signed, not cookied |

Every route that changes something refuses a request whose `Origin` is not the
app or the API. Sign-up is limited per IP, sign-in per address and per IP.

## Google sign-in

Without `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, `/v1/auth/google`
answers 503 and says so. That is deliberate: the flow is finished, the
credentials are not ours to invent.

To turn it on: Google Cloud console, APIs and Services, Credentials, create an
OAuth client ID of type Web application, and add
`http://localhost:8787/v1/auth/google/callback` as an authorised redirect URI.
Put the two values in `.env`.

Google needs a real domain for a deployed redirect URI, so the hosted version
needs the domain before this works outside localhost.

## Custody

Every account gets a real Stellar address. The key behind it is made by a
custodian, and which custodian is holding it is in the `chain_accounts` row
and in `/v1/health`, so a build never has to be guessed at.

Today that custodian is `local-dev`: the key is generated here and encrypted
with `CUSTODY_MASTER_KEY`. The keys and the signatures are real. The custody
is not, because whoever holds this server and this database can sign. It
refuses to start when `NODE_ENV` is production, and that refusal is not
configurable.

Turnkey is the one SECURITY.md section 2.1 locks in. `src/custody/turnkey.ts`
holds its place and refuses every call with the reason, rather than shipping a
client written from memory against an API nobody checked.

### The gate

Signing in gets you the app. Moving money needs the PIN as well, checked on
the signing call rather than on the screen that asks for it:

1. `POST /v1/custody/pin/verify` with the PIN, the action, and the exact
   details of what it moves.
2. The server hashes those details into a grant: single use, five minutes, and
   bound to that one action.
3. `POST /v1/custody/pay` spends the grant. The transaction is built here from
   the same values, so a grant for two dollars cannot sign two thousand.

The browser never sends a transaction, only an intent. A grant arrives in the
response body and belongs in memory, never in a cookie, because a cookie would
ride along with every request and carry the second lock with it.

Five wrong PINs lock the gate for fifteen minutes, and a locked gate does not
look at the PIN at all.

## The productive balance

Money that is sitting in cash above a small float goes into a money market
fund on its own. There is no invest button, and spending redeems exactly what
that payment is short and not a unit more, so the rest never stops earning.

There are three venues, and the Earn screen lists all three rather than only
the one in use.

**Blend** is the real one. It is a lending pool, not a fund, and anybody can
supply to it without asking. It is live on testnet and on mainnet, and
`src/fund/blend.ts` reimplements Blend's own interest curve rather than
approximating it, so the rate on screen is the pool's and not Rinde's guess at
it. Two things follow from it being a pool: the rate moves with borrowing
demand, and a withdrawal can be refused when the pool is fully lent out. Both
are said on screen.

**BENJI** is Franklin Templeton's tokenized government money market fund on
Stellar. `src/fund/benji.ts` implements it and refuses every call, because its
issuer sets `auth_required` and no trustline works until Franklin Templeton
authorizes it, and because BENJI does not exist on testnet. The file lists what
has to be true before it can stop refusing.

**`rinde-fund`** is a stand-in contract of ours with a fund's mechanics and
nothing behind it, which says so on screen. It exists because every tokenized
fund on Stellar is either gated or missing from testnet, checked issuer by
issuer, so without it the fund-shaped path has nothing to run against.

The default is the stand-in on testnet and Blend on mainnet. Testnet Blend runs
above 97% utilization with its rate modifier pinned at the ceiling, so it
quotes hundreds of percent a year, and it can make a withdrawal wait. Mainnet
has no stand-in and never will. `FUND_VENUE` overrides both.

How much cash stays out of the fund is the account holder's, not this file's.
`src/fund/settings.ts` holds the float and the smallest amount worth moving,
with the picked values from step 5 as the defaults. The float has a floor,
because Stellar closes an account that cannot cover its own base reserve, and
that floor is in the schema as well as in the code.

The PIN sits where money leaves your control. A deposit does not need one: the
contract pays out only to the account that paid in, so nobody else can move
those shares and no grant makes that safer. A payment does need one, and the
redemption that funds it rides on that same grant rather than asking twice.

## Money arriving

Five doors, one destination. An account gets an address on Stellar, Solana,
Base, Ethereum and Polygon, made on first ask, so an inbound transfer is
attributable without anybody quoting a reference number.

Three watchers read them. Horizon payments for Stellar, which counts the
operation that creates an account because that is the first money it ever
gets. `eth_getLogs` on the ERC-20 `Transfer` topic for the EVM chains, six
confirmations behind the head so a reorganisation cannot invent an arrival.
Signatures plus token balance deltas for Solana.

Anything new becomes a row in `arrival_jobs`, and the row is the whole of the
safety. `(source_chain, network, source_ref)` is unique, so a watcher that
runs twice creates one job. A move carries the state it expects in its
`where`, so two workers cannot both advance the same job. `source_ref` is the
Horizon operation id, or `txHash:logIndex` on an EVM chain, because one
transaction can carry several transfers.

A Stellar arrival enters at `credited` and the sweep runs on the event. That
is what replaces step 5's timer: money that lands while nobody is looking
goes to work anyway. `ARRIVALS_CRON_SECONDS` turns on the safety net behind
it, which picks up jobs that stopped mid-leg and accounts nobody has looked
at recently. It is off by default, because a process that polls four chains
on a timer should be switched on deliberately.

A leg that fails counts an attempt and writes the reason on the row. Past the
cap the job stops at `blocked`, so a key this process cannot open is not
retried every thirty seconds forever.

The cross-chain legs are not built. A job seen on Solana, Base, Ethereum or
Polygon goes straight to `blocked` with the reason on it, because carrying it
to Stellar needs a signer on the source chain and there is not one.
`src/arrivals/cctp.ts` holds Circle's real domain numbers, the testnet
contracts, the Iris sandbox host, and `CCTP_TODO`, the list of what is
missing.

## Money leaving

MoonPay, against sandbox credentials. The shape is forced by how a sell
actually works: MoonPay does not pull money. The person agrees a sale on
MoonPay's side, MoonPay names a deposit address and a tag, and the sending
app has to put the crypto there itself within 48 hours or the sale fails. So
Rinde signs a payment at the end, and the PIN gates it like any other.

The asset is XLM, and that is not a preference. MoonPay's live currency list
has `xlm` with `isSellSupported: true` and `supportsTestMode: true`, and
`usdc_xlm` with `isSellSupported: true` but `supportsTestMode: false`. USDC
on Stellar cannot be sold in sandbox, so this build sells XLM and says which.

`xlm` also has `supportsAddressTag: true`. MoonPay gives out one deposit
address and tells senders apart by the tag, which on Stellar is a text memo.
A deposit without it is money that arrived and cannot be matched to anybody,
so the memo is carried through the grant and onto the transaction rather
than treated as optional. `src/payments.ts` checks it in bytes, because
Stellar's 28 is a byte limit and not a character one.

What the grant is bound to is the point. The browser does not name the
destination: it names a cash out, and the destination, the memo and the
amount all come off that row, which MoonPay filled in. A stolen grant can
finish one sale the account already started, and nothing else.

The limits are asked, not assumed. MoonPay's minimum moves with the price,
and `GET /v3/currencies` is public, so `src/offramp/moonpay.ts` reads it,
caches it for ten minutes, and marks the value as a fallback when the call
fails rather than showing a stale number as if it had been checked.

The URL signature is HMAC-SHA256 over the query string *including* the
leading question mark, base64, URL encoded, appended last. MoonPay publishes
a test vector for it and `test/moonpay.test.ts` pins both that vector and
the wrong value you get by dropping the question mark.

The webhook is mounted at `/webhooks/moonpay`, outside `/v1`, because
everything under `/v1` is the browser's API and is guarded by an origin
check that is right for a cookie and wrong for a server. It is verified
against the raw body, and its timestamp is checked as well as its signature,
so a request somebody once saw cannot be replayed to mark a sale paid.

## Rules that are not negotiable here

- Every query is parameterised. There is no string interpolation of values
  anywhere in this package.
- Passwords are Argon2id at OWASP's current parameters. The plaintext is never
  written anywhere, logs included.
- The session cookie is `HttpOnly`, `Secure` outside development, `SameSite=Lax`,
  short lived, and it rotates. The database stores the SHA-256 of the token,
  never the token.
- The session cookie says you are signed in. It does not authorize moving
  money. That is the PIN gate, and it is a separate lock.
- `src/lib/handle.ts` is the authority on handle rules. The browser's copy is a
  convenience, and `test/handle-parity.test.ts` fails if the two drift.
- A wrong password and an unknown address give the same reply and take the same
  time, so neither tells an attacker whether an address is real.
- An ID token from Google is checked for issuer, audience, expiry and a
  verified address before it counts as proof of anything.
- The PIN is Argon2id, like the password, and is never stored or logged.
- A signing grant is spent by the UPDATE that checks it, so two requests racing
  with one grant produce one signature and one refusal.
- Every attempt to sign is logged, successful or not. Never the payload and
  never the signature.
- A fund is pinned by issuer address, never matched by asset code. Sixty five
  mainnet issuers use the code `BENJI` and one of them is Franklin Templeton.
- The stand-in fund never runs on mainnet. `FUND_CONTRACT.mainnet` is null and
  asking for it throws rather than falling back to something.
- A rate on screen is split into what the fund pays and what Rinde keeps.
  Showing only the net number would be honest; hiding the spread is not.
