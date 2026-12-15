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

Then, from this folder:

```bash
npm install
```

```bash
cp .env.example .env
```

Put your connection string in `DATABASE_URL`, then:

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
