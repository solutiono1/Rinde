/**
 * Issues Rinde's testnet equity stand-in and seeds a two-sided market for it.
 *
 * Why this exists. The product's claim is that a balance keeps earning until
 * the second it is spent. Until now the only asset an account could hold was
 * XLM, so "spend the thing you wanted to keep" had nothing to point at but the
 * network's own token. This issues one asset that is not XLM and gives it a
 * real order book, so the spend path can be shown against an asset a person
 * would rather not sell.
 *
 * What RAAPL is, exactly. A token this script issues on the Stellar testnet.
 * It is not Apple stock. It is not a claim on any company, it is backed by
 * nothing, and no oracle prices it. Its price here is a number chosen by this
 * script. It exists so that an atomic liquidation can be demonstrated against
 * a non-native asset on a public ledger.
 *
 * Why the market is against XLM and not USDC. Seeding a RAAPL/USDC book needs
 * a market maker holding testnet USDC, and that asset's issuer belongs to
 * Circle, not to us, so we cannot mint any. XLM comes from friendbot, which
 * means the book below is funded by the network's own faucet and depends on
 * nobody.
 *
 * The issuer is locked when the supply is out. Setting the master weight to
 * zero ends the account's ability to sign, so no further RAAPL can ever be
 * minted. The supply this script creates is the whole supply, and anyone can
 * check that on the ledger rather than take our word for it.
 *
 * Run:  node server/scripts/issue-stock.mjs
 */

import {
	Asset,
	BASE_FEE,
	Horizon,
	Keypair,
	Networks,
	Operation,
	TransactionBuilder,
} from "@stellar/stellar-sdk"

const HORIZON = "https://horizon-testnet.stellar.org"
const PASSPHRASE = Networks.TESTNET

/** The code the asset trades under. */
const CODE = "RAAPL"
/** How much of it exists, for good, once the issuer is locked. */
const SUPPLY = "200000"
/**
 * The fixed test price, in XLM per RAAPL. Arbitrary: it is set low so that the
 * faucet's 10,000 XLM buys a book deep enough to trade against, not because it
 * reflects any real instrument.
 */
const MID = 10
const SPREAD = 0.01

const server = new Horizon.Server(HORIZON)

async function friendbot(publicKey, label) {
	const res = await fetch(`https://friendbot.stellar.org/?addr=${publicKey}`)
	if (!res.ok && res.status !== 400) {
		throw new Error(`friendbot refused ${label}: ${res.status}`)
	}
	console.log(`  funded ${label}`)
}

async function submit(sourceKeypair, operations, label) {
	const source = await server.loadAccount(sourceKeypair.publicKey())
	const builder = new TransactionBuilder(source, {
		fee: BASE_FEE,
		networkPassphrase: PASSPHRASE,
	})
	for (const operation of operations) builder.addOperation(operation)
	const tx = builder.setTimeout(60).build()
	tx.sign(sourceKeypair)
	const result = await server.submitTransaction(tx)
	console.log(`  ${label}: ${result.hash}`)
	return result.hash
}

const issuer = Keypair.random()
const maker = Keypair.random()
const asset = new Asset(CODE, issuer.publicKey())

console.log("Issuing", CODE)
console.log("  issuer", issuer.publicKey())
console.log("  maker ", maker.publicKey())

console.log("\nFunding from friendbot")
await friendbot(issuer.publicKey(), "issuer")
await friendbot(maker.publicKey(), "maker")

console.log("\nOpening the maker's trustline")
await submit(
	maker,
	[Operation.changeTrust({ asset, limit: "1000000" })],
	"trustline",
)

console.log("\nPaying the whole supply to the maker")
await submit(
	issuer,
	[Operation.payment({ destination: maker.publicKey(), asset, amount: SUPPLY })],
	"supply",
)

console.log("\nLocking the issuer, so the supply can never grow")
await submit(issuer, [Operation.setOptions({ masterWeight: 0 })], "locked")

/* Two offers, so the asset can be both bought and sold.
   A bid: the maker gives up XLM to take RAAPL, which is the side a person
   sells into when they spend. Stellar prices an offer as units of the bought
   asset per unit of the sold one, so a bid of (MID - spread) XLM per RAAPL is
   1 / (MID - spread) here.
   An ask: the maker gives up RAAPL for XLM, which is the side a person buys
   from. */
const bid = MID * (1 - SPREAD)
const ask = MID * (1 + SPREAD)
const xlmForBids = "9000"

console.log("\nSeeding the book")
await submit(
	maker,
	[
		Operation.manageSellOffer({
			selling: Asset.native(),
			buying: asset,
			amount: xlmForBids,
			price: (1 / bid).toFixed(7),
		}),
		Operation.manageSellOffer({
			selling: asset,
			buying: Asset.native(),
			amount: "100000",
			price: ask.toFixed(7),
		}),
	],
	"offers",
)

console.log("\nDone.")
console.log(`  RINDE_STOCK_CODE=${CODE}`)
console.log(`  RINDE_STOCK_ISSUER=${issuer.publicKey()}`)
console.log(`  maker secret (keep out of the repo): ${maker.secret()}`)
