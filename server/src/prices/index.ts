/**
 * What a balance is worth in money people think in.
 *
 * Rinde holds testnet assets, and testnet XLM has no price of its own: no
 * real market trades it, and any number we made up for it would be a lie
 * dressed as a balance. So the rate here is the real one, for the real
 * asset, from a real market, and the app says so beside it. The quantity is
 * testnet; the price is not invented.
 *
 * CoinGecko is the source. Its keyless endpoint is rate limited per caller,
 * so the whole server shares one cached quote rather than every page load
 * fetching its own.
 */

const ENDPOINT = "https://api.coingecko.com/api/v3/simple/price"

/** Their id for each asset we hold, since "XLM" is not what they call it. */
const IDS = { XLM: "stellar", USDC: "usd-coin" } as const

export type Asset = keyof typeof IDS

/**
 * The currencies on offer.
 *
 * Every one was asked for and answered before it was put here. CoinGecko
 * does not carry the Tanzanian shilling, so it is not in the list: an app
 * that offers a currency and then cannot price it is worse than one that
 * never offered it.
 */
export const CURRENCIES = [
	"usd", "eur", "gbp", "ngn", "kes", "ghs", "zar", "ars",
	"brl", "inr", "php", "idr", "pkr", "bdt", "mxn", "try",
	"vnd", "egp", "ugx", "aed", "cad", "aud", "jpy",
] as const

export type Currency = (typeof CURRENCIES)[number]

export type Quote = {
	source: "coingecko"
	/** When the market data was last updated, not when we fetched it. */
	asOf: string
	prices: Record<Asset, Record<string, number>>
}

/** How long a quote is served before we go and ask again. */
const FRESH_MS = 60_000

/**
 * How long a quote may still be served once refreshing has started failing.
 * Past this we serve nothing, because a price old enough to be wrong is
 * worse for somebody about to spend than no price at all.
 */
const STALE_MS = 15 * 60_000

let held: { quote: Quote; got: number } | null = null
let inFlight: Promise<Quote | null> | null = null

/** Only for tests, so one case cannot leave its quote behind for the next. */
export function resetPrices() {
	held = null
	inFlight = null
}

export function parseQuote(body: unknown): Quote | null {
	if (typeof body !== "object" || body === null) return null
	const row = body as Record<string, Record<string, number> | undefined>

	const prices = {} as Record<Asset, Record<string, number>>
	let updated = 0

	for (const asset of Object.keys(IDS) as Asset[]) {
		const theirs = row[IDS[asset]]
		if (!theirs) return null

		const mine: Record<string, number> = {}
		for (const currency of CURRENCIES) {
			const value = theirs[currency]
			/* A missing or nonsense rate drops that currency rather than the
			   whole quote, so one currency they stop carrying does not take
			   the dollar down with it. */
			if (typeof value === "number" && Number.isFinite(value) && value > 0) {
				mine[currency] = value
			}
		}
		/* Without the dollar there is no headline figure to show, and the
		   rest would be a currency list with nothing behind it. */
		if (mine.usd === undefined) return null

		prices[asset] = mine
		const at = theirs.last_updated_at
		if (typeof at === "number" && at > updated) updated = at
	}

	return {
		source: "coingecko",
		asOf: new Date((updated || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
		prices,
	}
}

async function fetchQuote(): Promise<Quote | null> {
	const url =
		`${ENDPOINT}?ids=${Object.values(IDS).join(",")}` +
		`&vs_currencies=${CURRENCIES.join(",")}&include_last_updated_at=true`

	try {
		const answer = await fetch(url, {
			headers: { accept: "application/json" },
			signal: AbortSignal.timeout(8000),
		})
		if (!answer.ok) return null
		return parseQuote(await answer.json())
	} catch {
		/* No price is a state the app knows how to show. A thrown error here
		   would take down a page that only wanted to read a balance. */
		return null
	}
}

/**
 * The current quote, or null when there is none worth showing.
 *
 * A caller that gets null shows the amount in its own asset and no money
 * figure at all.
 */
export async function quote(): Promise<Quote | null> {
	const now = Date.now()
	if (held && now - held.got < FRESH_MS) return held.quote

	/* One refresh at a time. Without this a burst of page loads past the
	   minute mark would each fetch, which is how a keyless caller gets
	   rate limited. */
	if (!inFlight) {
		inFlight = fetchQuote().finally(() => {
			inFlight = null
		})
	}

	const fresh = await inFlight
	if (fresh) {
		held = { quote: fresh, got: Date.now() }
		return fresh
	}

	if (held && now - held.got < STALE_MS) return held.quote
	return null
}
