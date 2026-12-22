/** One place for how money is written, so no two screens disagree. */

export function money(value: number) {
	return value.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export function usd(value: number) {
	return `$${money(value)}`
}

/** Units of a token, which need more places than dollars do. */
export function units(value: number) {
	return value.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 4,
	})
}

export const MASK = "••••••"

/** `hide` comes from the account, so one toggle covers every screen. */
export function show(value: string, hide: boolean) {
	return hide ? MASK : value
}
