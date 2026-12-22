<div align="center">

<img src="docs/screens/landing.webp" width="880" alt="Rinde. Four chains in, one balance out." />

# Rinde

**A money app where the balance is never idle.**

_Four chains in, one balance out._

[Architecture](internal/ARCHITECTURE.md) · [Security](internal/SECURITY.md) · [Run it](#run-it)

Stellar testnet · Protocol 30 · five Soroban contracts live

</div>

---

## The idea

Receive money, send it to a handle, split a bill, lend someone a capped
allowance, lock funds against a goal. Ordinary things a payment app does.

The difference is what happens in between. Every dollar you are not spending
sits in a yield-bearing position rather than a dead balance, and a payment
unwinds exactly the amount it needs at the moment it needs it. You never
choose to invest and you never choose to cash out.

Rinde settles on Stellar and is built to carry value in from other chains, so
arriving from Solana or Base is not a bridge you operate. It is a deposit
address.

## The problem

Real assets on-chain are idle. Only about 2.6% of tokenized stocks are used as
DeFi collateral, and Stellar carries roughly $3-4B of real-world assets next to
about $187M of its own DeFi TVL. The value is there and it does nothing.

Meanwhile a payment app gives you a dead balance, and a DeFi app gives you
yield but asks you to manage positions, bridges and gas. Nobody hands a normal
person both, and starting a crypto wallet still means an extension, a seed
phrase and finding gas before anything works.

Rinde has no seed phrase. An account is an email address and a PIN.

## How it works

<div align="center">
<img src="docs/screens/home.png" width="880" alt="The Rinde home screen: total balance, what is earning, what is ready to spend." />
</div>

1. **Sign up.** Email and a password, or Google. A Stellar account is created
   and custodied for you. No seed phrase is ever shown, because none is yours
   to lose.
2. **Pick a handle.** People pay `@you`, not a 56-character address.
3. **Money arrives.** From another chain, it lands as spendable balance on
   Stellar. No wrapped asset, no bridge holding your money.
4. **It earns.** Idle balance goes into a lending pool or a money market fund.
   The rate shown is the venue's, never a number Rinde promises.
5. **You spend.** The payment redeems exactly what it needs. There is no
   separate cash-out step.

## Send to a handle

<div align="center">
<img src="docs/screens/send.png" width="880" alt="The receipt after a real payment, showing the Stellar transaction hash." />
</div>

No address to paste and no chain to pick. The handle resolves to an address
before the PIN is asked for, because the grant that authorizes the payment is
hashed against the address rather than the handle: one that changed hands in
between fails the hash instead of paying the wrong person. If the balance is
earning, the payment redeems exactly what it needs on the way out.

That screenshot is a real payment between two Rinde accounts on testnet.
Verify it:
[`fc5d0f31…2088d`](https://stellar.expert/explorer/testnet/tx/fc5d0f3155c6647e94372298a14e47e8d8462e11356a5a8719c51a9c4792088d),
ledger 6386910, 12.5 XLM.

## Money arrives from six chains

<div align="center">
<img src="docs/screens/arrive.png" width="880" alt="The Arrive screen, showing deposit addresses for Stellar, Solana, Base, Ethereum, Polygon, Arbitrum and Avalanche." />
</div>

Arrival is Circle's CCTP. Dollars are burned on the chain they landed on and
minted on Stellar, so there is no wrapped asset and no bridge's own solvency
standing between a person and their money.

| Chain | CCTP domain | Testnet |
|---|---|---|
| Stellar | 27 | destination |
| Ethereum | 0 | Sepolia |
| Avalanche | 1 | Fuji |
| Arbitrum | 3 | Sepolia |
| Solana | 5 | Devnet |
| Base | 6 | Sepolia |
| Polygon | 7 | Amoy |

Every address and chain id in `server/src/chains.ts` was read off the chain or
off Circle's own contract pages, not recalled. The USDC contracts were checked
by calling `symbol()` and `decimals()` on each one.

## The balance earns

<div align="center">
<img src="docs/screens/earn.png" width="880" alt="The Earn screen, showing the venue, the live rate and what has been earned." />
</div>

Three venues, picked by what is actually reachable on testnet rather than by
what reads well: a Blend v2 pool, a money-market position, and a local
stand-in. The rate on screen is read from the venue each time. Rinde does not
quote a rate of its own and does not guarantee one.

## Post-quantum signing

The `rinde-account` contract verifies **ML-DSA-65** signatures, the
post-quantum scheme CAP-0087 added in Protocol 30. A signer on that contract
can be an ML-DSA key or an Ed25519 one, and both share the same weights,
expiry and threshold. Its tests sign with a real FIPS 204 implementation
rather than with fixtures that agree with themselves.

Two limits, because this is easy to overclaim and worth getting right.

ML-DSA verification works inside a contract only. Stellar's transaction
signature scheme is still Ed25519, so a classic `G...` account cannot hold a
post-quantum signer no matter what it wants.

And accounts people make today do not use that contract. Signing up gets you a
custodied classic Stellar account, which is why the app shows you a `G...`
address. The contract is deployed and tested, and moving custody onto it is
the work that makes this reach users. Until that lands it is a capability we
have built and not a property of your balance.

## On testnet

| Contract | Address |
|---|---|
| `rinde-account` | [`CB4G6L3C…Y6IX`](https://stellar.expert/explorer/testnet/contract/CB4G6L3CHSQMPYNVHIGPKWWNRVLWXRI2EBSGNNW2DE5PGQZQJ5ZLY6IX) |
| `rinde-leash` | [`CDQKKYMA…52AS`](https://stellar.expert/explorer/testnet/contract/CDQKKYMASVFBVWO44DT7BJEASD5YMXRS53CJ46MOPZLEFMDFDNGI52AS) |
| `rinde-pledge` | [`CAYSDT54…3UNK`](https://stellar.expert/explorer/testnet/contract/CAYSDT54HGL4LWOVECQ2HT2TANCWUDXJDRRCSVL5EN7OUYNHHUJP3UNK) |
| `rinde-split` | [`CBBN64WD…DYMJ`](https://stellar.expert/explorer/testnet/contract/CBBN64WD22RFQZD77EMLLMJQFMV7HO4U4Z5JG6M5A34GDPMRPQFVDYMJ) |
| `rinde-fund` | [`CDCT33FT…MEXR`](https://stellar.expert/explorer/testnet/contract/CDCT33FTZ6L4LRUEHG6MAKNCPQSDTJ4TQQO6CQ4SX4WUEUHYPH6SMEXR) |

The account contract's code hash is
`813ac81e4f96b0956e320c0bc047f16a4331566791cbd49e19816d6fb172b4f4`. Contracts
move the native XLM Stellar Asset Contract,
[`CDLZFC3S…CYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC),
which is a real SEP-41 token. Earn reads the Blend testnet pool
[`CCEBVDYM…4HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF).

## What is real and what is not

The screenshots above are the running app, not mockups. This section is what a
judge should know before reading them.

| Part | Today |
|---|---|
| Soroban contracts | Real. Deployed to testnet, addresses above. |
| Cross-chain arrival | Real CCTP wiring against Circle's testnet contracts. |
| Custody | Real. Classic Stellar accounts, provisioned and never shown to the user. Not the account contract. |
| Sending to a handle | Real. The hash above is on the testnet ledger. |
| Balances on screen | Real testnet balances. A new account is funded by Stellar's friendbot, which grants 10,000 XLM, and testnet settles in XLM, so the figure is shown in dollars. It is not 10,000 US dollars. |
| Earn rate | Read live from the venue. |
| Bank transfer and card | MoonPay **sandbox** credentials. No real money moves. |
| Connect your own wallet | Not built, by design. |
| Mainnet | Nothing. Every mainnet address in the code is null on purpose. |

## What is not there yet

- **Borrow-against-asset spending.** Only redeem-at-spend ships. Borrowing
  against the position is a fast-follow.
- **Tokenized stocks.** The productive balance is a money-market position.
  Stellar's tokenized equities are not mature enough to custody yet.
- **Robinhood Chain.** It is second in our own rollout order because it
  carries the most tokenized-stock traffic, and it cannot be built: Circle
  does not list it in CCTP, in any domain table or contract set. The corridor
  needs Circle to support the chain first.
- **Post-quantum keys for real accounts.** The contract verifies ML-DSA-65,
  but custody still issues classic Stellar accounts, so no account a person
  holds carries a post-quantum key yet.
- **An audit.** None of these contracts has had one.
- **Live fiat.** Sandbox only, pending partner compliance approval.

## How to run

Three parts: Postgres, the API, the web app.

```bash
git clone https://github.com/solutiono1/Rinde.git && cd Rinde
```

The API needs a database and its own environment file.

```bash
cd server && cp .env.example .env && npm install
```

Point `DATABASE_URL` at a Postgres you can reach, then start it. Migrations
run on boot.

```bash
npm start
```

The web app is a separate workspace.

```bash
cd app && npm install && cd app && npx vite
```

Tests:

```bash
cd server && npx vitest run
```

```bash
cd app && cargo test --workspace
```

## How it is built

| Part | Made with |
|---|---|
| Contracts | Rust, `soroban-sdk` 30.1.0, five contracts |
| API | Hono on Node, Postgres, Zod |
| Chain access | `@stellar/stellar-sdk`, `viem` for EVM, `bs58` for Solana |
| Web | React, Vite, React Router, TanStack Query, Motion |
| Custody | Turnkey |
| Arrival | Circle CCTP v2 |

Planning documents, including the decision history behind everything above,
are in [`internal/`](internal/).

---

Testnet software, unaudited, and not a bank. Rinde holds no deposits and no
real money moves here.
