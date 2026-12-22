# Rinde contracts

Five Soroban contracts. Rust 1.93, soroban-sdk 28.0.0, built for
`wasm32v1-none`.

| Crate | What it is |
|---|---|
| `rinde-account` | A custom account. Owner keys and session keys that expire and cannot change the locks. |
| `rinde-leash` | A capped, revocable allowance, backed by the token's own allowance. |
| `rinde-pledge` | Locked funds, a witness, a deadline, and a permissionless keeper call. |
| `rinde-split` | A group tab. Each person settles their own share. |
| `rinde-fund` | A stable price money market fund, for testnet only. Stands in for BENJI, which is mainnet only and whose issuer authorizes every holder. |

Deployed ids are in `../scaffold.yml` and on the app's `/debug` page, which
reads them back off the ledger rather than printing a list.

## Working on them

```
cargo test -p rinde-leash                       # unit tests, no network
stellar contract build --package rinde-leash    # wasm
```

`cargo build` on its own will not build a contract: soroban-sdk refuses
unless it is driven by `stellar contract build`. That is the SDK's own check,
not a project rule.

## Deploying

Deliberate, never from a dev loop. Build the wasm, deploy it, then write the
new id into `scaffold.yml` and `app/app/src/lib/contracts.ts`.

```
stellar contract deploy \
  --wasm target/wasm32v1-none/release/rinde_leash.wasm \
  --source <your-key> --network testnet
```

`rinde-account` is uploaded once and deployed per person, so it goes through
`stellar contract upload` and the hash is what matters.

## House rules

- Every state-changing function emits an event. The ledger is the record, so
  a screen can be rebuilt from it without trusting our database.
- Every test is named after what it stops happening.
- State is written before any token call, so a token that calls back into the
  contract finds the new state, not the old one.
- A contract refuses with a named error rather than panicking, so the app can
  say what went wrong in a sentence.
- None of this has been audited. It is testnet.
