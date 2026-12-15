# Rinde API

Accounts, handles and sessions. The half of Rinde that is not the browser and
not the chain.

It holds identity and nothing else. No balance, no key, no address: money is on
Stellar and keys are with the custodian, and this service never sees either.
That line is in the schema on purpose, so it stays true.

## What is here

| Piece | File | What it is |
|---|---|---|
| Schema | `migrations/001_init.sql` | accounts, handles, sessions, reserved names |
| Accounts | `src/accounts.ts` | create, look up, Argon2id passwords |
| Handles | `src/handles.ts` | the registry, claiming, suggestions |
| Sessions | `src/sessions.ts` | issue, read, rotate, revoke, the cookie |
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
| GET | `/v1/health` | says whether the database is reachable |
| GET | `/v1/handles/:handle` | free, taken, reserved or invalid, with suggestions |

Auth endpoints land next. See `internal/PLAN.md`.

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
