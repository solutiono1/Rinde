/** One place for how money is written, so no two screens disagree. */

/**
 * An amount in the asset it is held in.
 *
 * Rinde leads with money now, and this is the line underneath it: the
 * quantity actually held, which is the part that is true whatever the market
 * did this minute.
 */
export function amount(value: number, asset: "XLM" | "USDC") {
	return `${units(value)} ${asset}`
}

/** The number on its own. More places than cash needs, because tokens do. */
export function units(value: number) {
	return value.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 4,
	})
}

export const MASK = "••••••"

export const TX = "https://stellar.expert/explorer/testnet/tx"
export const ACCOUNT = "https://stellar.expert/explorer/testnet/account"

/** An address short enough to sit in a sentence. */
export function short(address: string) {
	return `${address.slice(0, 4)}…${address.slice(-4)}`
}

/**
 * Two places, for a headline figure only. Always down, so the big number never
 * says somebody has more than they do.
 */
export function round(value: number) {
	return (Math.floor(value * 100) / 100).toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

/**
 * The same amount in money a person thinks in.
 *
 * Intl is given the currency and left to place the symbol, because where a
 * symbol goes and how the digits group is a property of the currency, not
 * something to hardcode once in dollars and get wrong everywhere else.
 *
 * Currencies whose smallest unit is large are shown whole: a price to the
 * hundredth of a Vietnamese dong is noise, not precision.
 */
export function fiat(value: number, currency: string) {
	const big = value >= 1000
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: currency.toUpperCase(),
		minimumFractionDigits: big ? 0 : 2,
		maximumFractionDigits: big ? 0 : 2,
	}).format(value)
}
