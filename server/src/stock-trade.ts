/**
 * Buying the asset, and spending it without selling it first.
 *
 * The second one is the point. A person holding a share and no cash can pay
 * someone an exact amount of cash in a single operation: Stellar's path
 * payment takes the amount the recipient must receive, finds a route through
 * the order book, and spends however much of the sent asset that route costs.
 * There is no sell, then wait, then send. It is one signature and one ledger
 * entry, and if the route cannot be filled nothing moves at all.
 *
 * That is the mechanism the whole product argues for, and on Stellar it is a
 * primitive rather than something to assemble out of a DEX aggregator and a
 * prayer. Everything in this file is a thin wrapper over it.
 */

import {
	Asset,
	BASE_FEE,
	Horizon,
	Memo,
	Operation,
	TransactionBuilder,
} from "@stellar/stellar-sdk"
import { logSigning, type ChainAccount } from "./chain-accounts.js"
import { custodianFor } from "./custody/index.js"
import { NETWORK_PASSPHRASE } from "./custody/local.js"
import { HORIZON, hasTrustline, lookupAccount, openTrustline } from "./stellar.js"
import { quoteStock, stockAsset, stockFor, stockToSpend } from "./stocks.js"

export class StockRefused extends Error {}

/** What the account holds of the stock, as a number, zero if it holds none. */
export async function heldStock(account: ChainAccount): Promise<number> {
	const stock = stockFor(account.network)
	if (!stock) return 0
	const onChain = await lookupAccount(account.publicKey, account.network).catch(() => null)
	if (!onChain?.exists) return 0
	return Number(
		onChain.balances.find((balance) => balance.asset === stock.code)?.amount ?? 0,
	)
}

/**
 * Makes sure the account can hold the stock at all.
 *
 * Stellar will not let an account receive an asset it has no trustline to, and
 * a trustline locks half an XLM of reserve. That cost is why this is not done
 * at signup for every asset that might one day exist: it happens the first
 * time a person actually buys.
 */
async function readyToHold(account: ChainAccount): Promise<void> {
	const stock = stockFor(account.network)
	if (!stock) throw new StockRefused("This network has no test share.")
	const holds = await hasTrustline(
		account.publicKey,
		stock.code,
		stock.issuer,
		account.network,
	)
	if (holds) return
	try {
		await openTrustline({
			publicKey: account.publicKey,
			keyRef: account.keyRef,
			custodian: account.custodian,
			code: stock.code,
			issuer: stock.issuer,
			network: account.network,
		})
	} catch {
		throw new StockRefused(
			"Your account could not take on the share. It needs about half an XLM spare to hold a new asset.",
		)
	}
}

type Submitted = { hash: string; spent?: string }

async function signAndSubmit(
	account: ChainAccount,
	operations: Parameters<TransactionBuilder["addOperation"]>[0][],
	memo: string | undefined,
	action: string,
	note: { ip?: string | null; userAgent?: string | null },
): Promise<Submitted> {
	const server = new Horizon.Server(HORIZON[account.network])
	const source = await server.loadAccount(account.publicKey)
	const builder = new TransactionBuilder(source, {
		fee: (Number(BASE_FEE) * 10).toString(),
		networkPassphrase: NETWORK_PASSPHRASE[account.network],
	})
	for (const operation of operations) builder.addOperation(operation)
	if (memo) builder.addMemo(Memo.text(memo))
	const built = builder.setTimeout(60).build()

	const keeper = custodianFor(account.custodian)
	const signed = TransactionBuilder.fromXDR(
		await keeper.sign({
			keyRef: account.keyRef,
			publicKey: account.publicKey,
			xdr: built.toXDR(),
			network: account.network,
		}),
		NETWORK_PASSPHRASE[account.network],
	)
	const hash = Buffer.from(signed.hash()).toString("hex")

	try {
		await server.submitTransaction(signed)
	} catch (error) {
		const codes = (
			error as { response?: { data?: { extras?: { result_codes?: unknown } } } }
		).response?.data?.extras?.result_codes
		const detail = codes ? JSON.stringify(codes) : String(error).slice(0, 300)
		await logSigning({
			accountId: account.accountId,
			chain: account.chain,
			network: account.network,
			action,
			custodian: keeper.name,
			outcome: "failed",
			detail: detail.slice(0, 500),
			ip: note.ip,
			userAgent: note.userAgent,
		})
		/* The one refusal worth naming. Everything else is a thin book or a
		   price that moved, and both read the same to a person. */
		if (detail.includes("op_under_destmin") || detail.includes("op_over_sendmax")) {
			throw new StockRefused(
				"The price moved while this was being signed. Ask again and it will be quoted fresh.",
			)
		}
		if (detail.includes("op_too_few_offers") || detail.includes("op_no_issuer")) {
			throw new StockRefused("There is nobody trading the share right now.")
		}
		throw new StockRefused("The network would not take that trade.")
	}

	await logSigning({
		accountId: account.accountId,
		chain: account.chain,
		network: account.network,
		action,
		custodian: keeper.name,
		outcome: "signed",
		detail: hash,
		ip: note.ip,
		userAgent: note.userAgent,
	})
	return { hash }
}

/**
 * Buys the stock with XLM already in the account.
 *
 * Strict send, because a person buying says how much they want to put in, not
 * how many units they want out. The floor on what comes back is the quote less
 * the same margin a sale allows, so a book that moved under the order costs a
 * little rather than failing.
 */
export async function buyStock(
	account: ChainAccount,
	spendXlm: string,
	note: { ip?: string | null; userAgent?: string | null } = {},
): Promise<{ hash: string }> {
	const stock = stockFor(account.network)
	if (!stock) throw new StockRefused("This network has no test share.")

	const spend = Number(spendXlm)
	if (!Number.isFinite(spend) || spend <= 0) {
		throw new StockRefused("Say how much to put in.")
	}

	const { ask } = await quoteStock(account.network)
	if (ask === null) throw new StockRefused("There is nobody selling the share right now.")

	await readyToHold(account)

	/* Worst acceptable fill, which is the mirror of the ceiling a sale sets. */
	const floor = ((spend / ask) * 0.99).toFixed(7)

	return signAndSubmit(
		account,
		[
			Operation.pathPaymentStrictSend({
				sendAsset: Asset.native(),
				sendAmount: spend.toFixed(7),
				destination: account.publicKey,
				destAsset: stockAsset(stock),
				destMin: floor,
			}),
		],
		undefined,
		"stock.buy",
		note,
	)
}

/**
 * Pays someone an exact amount of XLM out of the stock, in one operation.
 *
 * The recipient is paid in XLM and never learns that a share was sold to do
 * it, which is the arrangement the whole thesis rests on: the person spending
 * keeps the asset they wanted to keep until the last possible moment, and the
 * person being paid takes something stable.
 */
export async function spendStock(
	account: ChainAccount,
	intent: { destination: string; amount: string; memo?: string },
	note: { ip?: string | null; userAgent?: string | null } = {},
): Promise<{ hash: string; sold: string; ceiling: string }> {
	const stock = stockFor(account.network)
	if (!stock) throw new StockRefused("This network has no test share.")

	const { bid } = await quoteStock(account.network)
	const ceiling = stockToSpend(intent.amount, bid)
	if (ceiling === null) {
		throw new StockRefused("There is nobody bidding for the share right now.")
	}

	const held = await heldStock(account)
	if (held < Number(ceiling)) {
		throw new StockRefused(
			`Paying ${Number(intent.amount).toFixed(2)} XLM out of the share takes about ${Number(ceiling).toFixed(4)} of it, and you hold ${held.toFixed(4)}.`,
		)
	}

	/* The recipient must already exist: a path payment cannot create an
	   account, only a plain native payment can. Saying so here beats letting
	   Horizon answer op_no_destination. */
	const theirs = await lookupAccount(intent.destination, account.network)
	if (!theirs.exists) {
		throw new StockRefused(
			"That address is not on the network yet. Send it some XLM the ordinary way first.",
		)
	}

	const done = await signAndSubmit(
		account,
		[
			Operation.pathPaymentStrictReceive({
				sendAsset: stockAsset(stock),
				sendMax: ceiling,
				destination: intent.destination,
				destAsset: Asset.native(),
				destAmount: Number(intent.amount).toFixed(7),
			}),
		],
		intent.memo,
		"stock.spend",
		note,
	)

	/* What it actually cost, read back off the account rather than assumed
	   from the quote, because only the fill is the truth. */
	const after = await heldStock(account)
	return {
		hash: done.hash,
		sold: Math.max(0, held - after).toFixed(7),
		ceiling,
	}
}
