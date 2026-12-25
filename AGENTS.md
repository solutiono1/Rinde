# Rinde: notes for coding agents

Rinde is a money app on Stellar testnet where the balance keeps earning until
the second it is spent. The README says what is real, what is not and how to
run it. Where this file and the README disagree, the README is right.

## Layout

- `server/`: the API. Hono on Node, Postgres, custody, Blend, CCTP, MoonPay.
- `app/app/`: the web app. React and Vite.
- `app/contracts/`: five Soroban contracts in Rust.
- `internal/`: planning documents and the decision history.

## Checks

```bash
cd server && npx tsc --noEmit && npx vitest run
```

```bash
cd app/app && npx tsc --noEmit -p tsconfig.app.json
```

```bash
cd app && cargo test --workspace
```

The server tests need a Postgres they can write to. See `server/test/setup.ts`.

## Rules

- No made-up data anywhere. If a figure cannot be read, the screen says so.
- Write amounts in the asset they are held in. Nothing here knows a price.
- A payment whose reply was lost is unconfirmed, never failed.
- Testnet only. Every mainnet address in the code is null on purpose.
