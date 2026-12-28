<div align="center">

<img src="docs/screens/landing.webp" width="880" alt="The Rinde landing page." />

# Rinde

**A money app where your balance keeps earning until the second you spend it.**

[Architecture](internal/ARCHITECTURE.md) · [Security](internal/SECURITY.md) · [Run it](#run-it)

Stellar testnet · Protocol 30 · five Soroban contracts live

</div>

---

## The idea

Receive money, send it to a handle, split a bill, lend someone a capped
allowance, lock funds against a goal. Ordinary things a payment app does.

The difference is what happens in between. Your balance is supplied to a
lending pool instead of sitting dead, and paying does not mean selling it. Pay
somebody in USDC and Rinde borrows that USDC against your balance on the spot.
What you hold stays where it is and keeps earning, and you see the loan, its
rate and what you will owe before you enter your PIN.

Rinde settles on Stellar. Tokenized stocks as the balance you borrow against
are where this is going and are not built yet: today the balance is XLM.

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
3. **Money arrives.** To your Stellar address, or as USDC on another chain.
4. **It earns.** The balance goes into Blend, a lending pool on Stellar. The
   rate shown is the pool's, never a number Rinde promises.
5. **You spend.** In USDC, Rinde borrows it against your balance. In XLM, it
   takes out what the payment and its fees need.

## Send to a handle

<div align="center">
<img src="docs/screens/send.png" width="880" alt="The Send screen before the PIN, showing the amount, the loan, its interest and what will be owed." />
</div>

No address to paste and no chain to pick. The handle resolves to an address
before the PIN is asked for, because the grant that authorizes the payment is
hashed against the address rather than the handle: one that changed hands in
between fails the hash instead of paying the wrong person.

That payment went through on testnet on 2026-12-25, between two Rinde accounts.
Verify each step:

| Step | Transaction |
|---|---|
| 9,896.99 XLM supplied to Blend | [`2c6ff0e1…aabfd9`](https://stellar.expert/explorer/testnet/tx/2c6ff0e1f062278ef2a1082a894d02fc5c77d326302013680957176382aabfd9) |
| 5 USDC borrowed against it | [`e825ac30…7b5bf5`](https://stellar.expert/explorer/testnet/tx/e825ac30cc081364b797d7644a52a437b23afd204a6f47c12045d9b2b17b5bf5) |
| 5 USDC sent to the handle | [`7f62d5b5…5fefbb`](https://stellar.expert/explorer/testnet/tx/7f62d5b58b8ab73675e50115e8987b2fb483221fae9ef34a9baf24780b5fefbb) |

## Money arrives from other chains

<div align="center">
<img src="docs/screens/arrive.png" width="880" alt="The Arrive screen, with an address on Stellar and on each supported chain." />
</div>

Arrival is Circle's CCTP. Dollars are burned on the chain they landed on and
minted on Stellar, so there is no wrapped asset.

This path is written against Circle's testnet contracts, and **no real transfer
has been carried end to end yet**. The Solana address can be watched but money
cannot be moved off it. XLM and USDC sent straight to the Stellar address work
today.

| Chain | CCTP domain | Testnet |
|---|---|---|
| Stellar | 27 | destination |
| Ethereum | 0 | Sepolia |
| Avalanche | 1 | Fuji |
| Arbitrum | 3 | Sepolia |
| Solana | 5 | Devnet, watched only |
| Base | 6 | Sepolia |
| Polygon | 7 | Amoy |

Every address and chain id in `server/src/chains.ts` was read off the chain or
off Circle's own contract pages, not recalled. The USDC contracts were checked
by calling `symbol()` and `decimals()` on each one.

## The balance earns

<div align="center">
<img src="docs/screens/earn.png" width="880" alt="The Earn screen, showing the venue, the live rate and what has been earned." />
</div>

The balance goes to a Blend v2 lending pool, and the rate on screen is read from
that pool each time. Testnet pools quote rates nobody would pay with real
money, often over a hundred percent a year, so treat it as proof of the plumbing
and not as a return. BENJI, Franklin Templeton's money market fund, is listed as
"not yet" because its issuer has to approve every holder.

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
| `rinde-leash` | [`CAIZV56W…UYLK`](https://stellar.expert/explorer/testnet/contract/CAIZV56WESZPYOBYCAE4736LZJ72NUK6SASULGM6J467CZZCYFGDUYLK) |
| `rinde-pledge` | [`CAYSDT54…3UNK`](https://stellar.expert/explorer/testnet/contract/CAYSDT54HGL4LWOVECQ2HT2TANCWUDXJDRRCSVL5EN7OUYNHHUJP3UNK) |
| `rinde-split` | [`CBBN64WD…DYMJ`](https://stellar.expert/explorer/testnet/contract/CBBN64WD22RFQZD77EMLLMJQFMV7HO4U4Z5JG6M5A34GDPMRPQFVDYMJ) |
| `rinde-fund` | [`CC4X7FS5…NRNK`](https://stellar.expert/explorer/testnet/contract/CC4X7FS5HDXCDSGNR7SHNAHAADIY7DEAQ3JJT2IAMSIG4BF2BXGLNRNK) |

`rinde-fund` is deployed but is not a venue: it is a development stand-in for
exercising the fund-shaped path, its yield comes out of a pot an admin tops up,
and money is never offered it. Earn uses Blend.

The account contract's code hash is
`813ac81e4f96b0956e320c0bc047f16a4331566791cbd49e19816d6fb172b4f4`. Contracts
move the native XLM Stellar Asset Contract,
[`CDLZFC3S…CYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC),
which is a real SEP-41 token. Earn reads the Blend testnet pool
[`CCEBVDYM…4HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF).

### The share

| | |
|---|---|
| Asset | `RAAPL`, a classic Stellar asset |
| Issuer | [`GABUVAZ4…ZH35`](https://stellar.expert/explorer/testnet/account/GABUVAZ4WJUZIRZTXB3CVHMUQWLYZ7KPGPU23IEC2UYESYALUFCDZH35) |
| Supply | 200,000, and final: the issuer's master weight is zero, so it can never sign again |
| Market | A two-sided book against XLM, seeded by `server/scripts/issue-stock.mjs` |

**`RAAPL` is not Apple stock.** It is a token Rinde minted on the testnet. No
company stands behind it, nothing backs it, and no oracle prices it: the price
is a number the seeding script chose. It exists because spending an asset you
would rather keep is the whole argument of this product, and arguing it needs
something to point at that is not the network's own token. The API sends that
sentence with every balance it reports, so no screen can show the number and
drop the warning.

Paying someone out of it, on the ledger:
[`1c92807a…`](https://stellar.expert/explorer/testnet/tx/1c92807a94a9f9beda2fc7009f1d71547382b2b9ee98e681e31491aedd8f3332).
An account holding 100 `RAAPL` and no spare cash paid another account exactly
50.0000000 XLM, gave up 5.0505050 `RAAPL`, and its own XLM moved only by the
fee. One `pathPaymentStrictReceive`, one signature, one ledger entry.

### Private balances

The share can also be held confidentially. OpenZeppelin's Confidential Token
suite is deployed on testnet and wrapped around `RAAPL`, so a holding can be
moved into a form where the amount is a Pedersen commitment on the Grumpkin
curve rather than a number anybody can read, and every operation that spends
private state carries a zero-knowledge proof the contract checks on chain.

| Contract | Address |
|---|---|
| Confidential token, over `RAAPL` | [`CCFMDDFK…7UNA`](https://stellar.expert/explorer/testnet/contract/CCFMDDFKX2OO23MF6BUK27JPCLWG2O7BOVZBLRYRFO3WIDCCOHYG7UNA) |
| Allowlist policy | [`CBUDKVU7…D6JU`](https://stellar.expert/explorer/testnet/contract/CBUDKVU7NGV2IWZZANXJIGAKELQ6RQBJI5UA4G5VMSTA4ZHWL4V2D6JU) |
| Verifier, 7 circuits registered | [`CCYMGWE2…A3HP`](https://stellar.expert/explorer/testnet/contract/CCYMGWE26ET4TPVKTBRSYBFL6L27HRFIKNXZGYRFVHEJIX6MUYBQA3HP) |
| Auditor registry | [`CB3JLNUN…TWYD`](https://stellar.expert/explorer/testnet/contract/CB3JLNUNZ7XDPR73MZRZ6CE753YAMYTSCZGSSDS5WLQ4HTNPU2F3TWYD) |
| Factory | [`CDS5QMMI…TQI6`](https://stellar.expert/explorer/testnet/contract/CDS5QMMIDLXJFMO675ULCXL6V6L2NIUXS3TCT2SK555J4TKRXVTOTQI6) |
| `RAAPL` asset contract | [`CBJIUM4K…E54N`](https://stellar.expert/explorer/testnet/contract/CBJIUM4K5655JCDBCXM3B5XGXW6KXXXT3CPRQNJFS62AB6R25FQXE54N) |

**These contracts are OpenZeppelin's, not ours.** They are the audited
`stellar-confidential` v0.8 example suite, built from source and deployed by us
with the seven pinned verification keys registered and the token bound to our own
asset. What is ours is the choice of what to protect and the wiring.

**What works and what does not.** The suite is deployed, configured and readable
on chain: the token reports its policy and `sac_passthrough`, and the verifier
returns a key for every circuit. What is not done is the client. Registering an
account, depositing into it and transferring confidentially each need an
UltraHonk proof built off chain, and the Rinde app does not build one yet. So no
balance has been made private through this deployment, and the app does not link
to it. The contracts are real and verifiable; the feature on top of them is not
finished.

**Two limits worth stating plainly.** OpenZeppelin says the on-chain contracts
and circuits are audited and that the SDK and demo app are not, being "in active
development, intended for testnet, and not production-ready". And the design
gives confidentiality, not anonymity: amounts and balances are hidden, while
sender and recipient addresses stay visible on chain. The auditor key registered
here is the example one, whose secret is the number 1, so anyone can decrypt its
ciphertexts. That is fine for a testnet demonstration and would be a hole in
anything else.

### Check all of that yourself

Every address on this page is read out of this file and asked about on
testnet by one script, so none of it has to be taken on trust:

```bash
node server/scripts/verify-claims.mjs
```

It prints a line per address and exits non-zero if any of them is not there.
Last run: 13 contracts and 1 account, all live.

## What is real and what is not

The screenshots above are the running app on testnet, not mockups. This section is what a
judge should know before reading them.

| Part | Today |
|---|---|
| Soroban contracts | Real. Deployed to testnet, addresses above. |
| Cross-chain arrival | Code written against Circle's testnet contracts. No real transfer carried end to end yet. |
| Custody | Two backends, and which one holds a key is recorded on the key. Turnkey is implemented against their SDK and takes over once its credentials are set; without them, keys are made on our server and stored encrypted there, which is a development arrangement and not a regulated custodian. The Turnkey path has not yet been run against their API, because we hold no Turnkey account. |
| Borrowing to pay | Real, against Blend's testnet pool. Hashes above. |
| Holding a share | Real, and ours. `RAAPL` is a token Rinde issued on testnet, with a locked issuer and a real order book. It is not a security and nothing backs it. |
| Spending the share | Real. One path payment delivers an exact amount of XLM and spends whatever the book charges. Hash above. |
| Private balances | Contracts deployed and verifiable, listed above. No balance made private yet: that needs a proving client the app does not have. |
| Sending to a handle | Real. The hash above is on the testnet ledger. |
| Balances on screen | Real testnet balances. A new account gets 10,000 test XLM from Stellar's friendbot, and Add money has a button that asks it for more when you run dry. |
| Money figures | The quantity is testnet. The rate is the real market rate for the real asset, read server side from CoinGecko and cached, in any of 23 currencies. Testnet XLM has no market of its own, so the alternative was a made up number. Where nothing can price an asset, no money figure is shown at all: the test share carries none. |
| Earn rate | Read live from Blend's testnet pool. |
| Cashing out to a bank | MoonPay integration written and tested against its documented API. Sandbox keys are set on the deployment, and `/v1/health` reports whether a given deployment holds them. No cash out has been carried end to end. |
| Bank transfer in, and cards | Not built. |
| Connect your own wallet | Not built, by design. |
| Mainnet | Nothing. Every mainnet address in the code is null on purpose. |

## What is not there yet

- **A real tokenized security.** The share you can hold and spend is one Rinde
  minted on testnet, and that is the honest limit of it. Real tokenized funds
  and equities do exist on Stellar, and passed five billion dollars this year,
  but they live on mainnet and their issuers decide who may hold them. Standing
  one of those up means an issuer agreeing to it, not more code from us.
- **Borrowing against the share.** Spending it sells it. Borrowing against it
  would need a lending market that accepts it as collateral, and Blend's
  testnet pool picks its own reserves, which we do not control. So today the
  share sells and XLM borrows, and both paths are real.
- **Private payments, in use.** The confidential token suite is deployed over
  the share and the addresses are above, but nothing has been made private
  through it. Each of register, deposit and transfer needs an UltraHonk proof
  generated off chain, and the app builds none. Finishing it is a client
  problem, not a contract one.
- **A card.** Part of the idea. Not built.
- **Solana out.** The Solana address is watched, and nothing can be moved off
  it.
- **Robinhood Chain.** It is second in our own rollout order because it
  carries the most tokenized-stock traffic, and it cannot be built: Circle
  does not list it in CCTP, in any domain table or contract set. The corridor
  needs Circle to support the chain first.
- **Post-quantum keys for real accounts.** The contract verifies ML-DSA-65,
  but custody still issues classic Stellar accounts, so no account a person
  holds carries a post-quantum key yet.
- **Turnkey, proven.** The integration is written against their own SDK and
  switches on the moment three credentials exist, and the routing that decides
  who signs for an existing key is tested. What has not happened is a single
  real call to Turnkey, because we hold no account with them. So it is real
  code on an unproven wire, and that is the whole claim.
- **An audit.** None of these contracts has had one.
- **Live fiat.** Needs a partner's approval first.

## How to run

Three parts: Postgres, the API, the web app. Every command below was run from a
clean clone before being written here.

**Prerequisites.** Node 22 (the build is pinned to it), Postgres 16, and, for the
contract tests, Rust with the `wasm32v1-none` target.

### 1. The database

The API reads `DATABASE_URL` and runs its migrations on boot, but it will not
create the database itself. With a local Postgres:

```bash
sudo -u postgres psql -c "create role rinde login password 'rinde'"
sudo -u postgres psql -c "create database rinde_dev owner rinde"
```

Those credentials are what `server/.env.example` already points at. Any other
Postgres works: put its URL in `DATABASE_URL` instead.

### 2. The API

```bash
git clone https://github.com/solutiono1/Rinde.git && cd Rinde
cd server && cp .env.example .env && npm install && npm start
```

It listens on `localhost:8787`. Migrations run at boot, so the first start
creates the schema. Check it:

```bash
curl localhost:8787/v1/health
```

Nothing else is required. Every external integration is optional and the API
says which ones are switched off rather than failing: cashing out needs MoonPay
sandbox keys, sign-in emails need a Resend key, and "Continue with Google" needs
an OAuth client. Without them the rest of the app works, on testnet money.

### 3. The web app

```bash
cd app && npm install && cd app && npx vite
```

It looks for the API on `localhost:8787`. A production build refuses to start
until `PUBLIC_API_URL` says where the API is.

### Tests

The server's tests need the database and nothing else. They do not read `.env`,
because that file carries deployed origins which make the request tests fail, so
pass the URL on the command line:

```bash
cd server && DATABASE_URL=postgres://rinde:rinde@127.0.0.1:5432/rinde_dev npm test
```

382 tests, 29 files.

```bash
cd app && cargo test --workspace
```

83 tests across the five contracts.

## How it is built

| Part | Made with |
|---|---|
| Contracts | Rust, `soroban-sdk` 30.1.0, five contracts |
| API | Hono on Node, Postgres, Zod |
| Chain access | `@stellar/stellar-sdk`, `viem` for EVM, `bs58` for Solana |
| Web | React, Vite, React Router, TanStack Query, Motion |
| Custody | Turnkey when configured, else keys encrypted on our own server. Testnet only |
| Lending | Blend v2 |
| Arrival | Circle CCTP v2 |

Planning documents, including the decision history behind everything above,
are in [`internal/`](internal/).

## When this was built

The first commit is 13 December 2026, and the ones after it are dated in the
log for anybody who wants to read the work in order. Nothing here was taken
from an earlier project of ours, and nothing was written beforehand and
backdated into place.

The planning documents in [`internal/`](internal/) came first, which is why
the earliest commits are prose rather than code. They are part of the entry
and they are dated the same way.

Two things in the tree are not ours and were not written here. The app began
from [Stellar Scaffold](https://github.com/stellar-scaffold/cli), which left
behind `app/app-lib`, the example contract `app/contracts/guess-the-number`,
the workflows in `app/.github` and `app/README.md`; and the dependencies in
the lockfiles are other people's, as dependencies are. Everything else, the
five Rinde contracts, the API, the app and the documents, was written for
this hackathon.

## Licence

Apache 2.0. See [`LICENSE`](LICENSE).

---

Testnet software, unaudited, and not a bank. Rinde holds no deposits and no
real money moves here.
