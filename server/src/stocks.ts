/**
 * The asset a person would rather not sell.
 *
 * Rinde's claim is that a balance keeps earning until the second it is spent.
 * Proving that needs something worth keeping, and until this file existed the
 * only asset an account could hold was XLM, the network's own token. Spending
 * the thing you are trying to hold onto is the whole product, so there has to
 * be a thing.
 *
 * What RAAPL is, plainly. A token Rinde issued on the Stellar testnet with
 * `server/scripts/issue-stock.mjs`. It is not Apple stock. It is not a claim
 * on any company, nothing backs it, no oracle prices it, and its price is a
 * number the seeding script chose. It exists so that an atomic liquidation can
 * be shown against an asset that is not the network's own, on a public ledger
 * anyone can read. Every screen that shows it says so, and so does the README.
 *
 * Its supply cannot grow. The issuing account's master weight was set to zero
 * once the supply was out, which ends its ability to sign anything, so the
 * 200,000 that exist are all that will ever exist. That is checkable on the
 * ledger rather than a promise made here.
 *
 * Why the market is priced in XLM and not USDC. A book needs a market maker
 * holding both sides. Testnet USDC is issued by Circle, not by us, so we
 * cannot mint any to bid with, and a book nobody can seed is not a book. XLM
 * comes from the network's own faucet, so the liquidity behind every number
 * here depends on nobody but Stellar.
 */

import { Asset } from "@stellar/stellar-sdk"
import { setting } from "./lib/setting.js"
import type { Network } from "./custody/types.js"
import { HORIZON } from "./stellar.js"

export type StockAsset = {
	code: string
	issuer: string
	/** What a person is told they are holding, in as few words as possible. */
	label: string
}

export const STOCK: Record<Network, StockAsset | null> = {
	testnet: {
		code: setting("RINDE_STOCK_CODE") ?? "RAAPL",
		issuer:
			setting("RINDE_STOCK_ISSUER") ??
			"GABUVAZ4WJUZIRZTXB3CVHMUQWLYZ7KPGPU23IEC2UYESYALUFCDZH35",
		label: "Test share",
	},
	/* There is no mainnet stand-in and there will not be one. On mainnet this
	   slot holds a real tokenized security from a real issuer or it holds
	   nothing, because an asset we minted ourselves is a demonstration and
	   has no business standing in for someone's savings. */
	mainnet: null,
}

export function stockFor(network: Network): StockAsset | null {
	return STOCK[network]
}

export function stockAsset(stock: StockAsset): Asset {
	return new Asset(stock.code, stock.issuer)
}

/**
 * What the book will pay, and what it will charge.
 *
 * Read from Horizon at the moment it is needed rather than cached, because a
 * price that moved between the quote and the signature is the one case this
 * number exists to catch.
 */
export type Quote = {
	/** XLM paid for one unit, by the best bid. Null when nobody is bidding. */
	bid: number | null
	/** XLM charged for one unit, by the best ask. Null when nobody is asking. */
	ask: number | null
}

export async function quoteStock(network: Network): Promise<Quote> {
	const stock = stockFor(network)
	if (!stock) return { bid: null, ask: null }

	const url = new URL(`${HORIZON[network]}/order_book`)
	url.searchParams.set(
		"selling_asset_type",
		stock.code.length > 4 ? "credit_alphanum12" : "credit_alphanum4",
	)
	url.searchParams.set("selling_asset_code", stock.code)
	url.searchParams.set("selling_asset_issuer", stock.issuer)
	url.searchParams.set("buying_asset_type", "native")

	const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
	if (!res.ok) return { bid: null, ask: null }
	const book = (await res.json()) as {
		bids?: { price: string }[]
		asks?: { price: string }[]
	}
	const best = (side: { price: string }[] | undefined) => {
		const price = Number(side?.[0]?.price)
		return Number.isFinite(price) && price > 0 ? price : null
	}
	return { bid: best(book.bids), ask: best(book.asks) }
}

/**
 * How much stock to put up to be sure of delivering an exact amount of XLM.
 *
 * A path payment takes a ceiling, not a price. Set it at exactly what the
 * current bid implies and the payment fails the moment anyone trades ahead of
 * it, which on a public ledger is most of the time. Set it at no ceiling and a
 * thin book empties the account. So the ceiling is the quote plus a margin,
 * and the margin is the most a person can lose to the market between asking
 * and signing.
 *
 * Only what the book actually fills is spent. The ceiling is a limit, not a
 * price, so a person who is quoted a worse price than they get keeps the
 * difference.
 */
export const SLIPPAGE = 0.01

export function stockToSpend(destAmount: string, bid: number | null): string | null {
	if (bid === null || bid <= 0) return null
	const wanted = Number(destAmount)
	if (!Number.isFinite(wanted) || wanted <= 0) return null
	return ((wanted / bid) * (1 + SLIPPAGE)).toFixed(7)
}
