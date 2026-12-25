/** One place for how money is written, so no two screens disagree. */

/**
 * An amount in the asset it is held in.
 *
 * There is no dollar sign anywhere in Rinde. Nothing here knows a price, and
 * an XLM balance with a dollar sign in front of it is a different amount.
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
