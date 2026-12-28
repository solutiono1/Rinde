import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from "react"
import { call } from "../lib/api"
import { useAccount } from "./AccountProvider"

/**
 * The market price of what an account holds, and the currency to show it in.
 *
 * The quantities in Rinde are testnet. The price is not: it is the real
 * market rate for the real asset, fetched by the server from a real
 * provider. Every screen that shows money says which of the two it is
 * reading, so nobody mistakes testnet XLM for a testnet dollar.
 *
 * When there is no price the app shows the asset and no money figure. That
 * is the honest state, and it is why `fiatOf` returns null rather than zero.
 */

export type Asset = "XLM" | "USDC"

type Quote = {
	ok: true
	source: string
	asOf: string
	currencies: string[]
	prices: Record<Asset, Record<string, number>>
}

type Rates = {
	/** The currency chosen in settings, lowercase, as the server names it. */
	currency: string
	setCurrency: (next: string) => void
	/** Every currency the server can actually price. Empty until it answers. */
	currencies: string[]
	/** When the market data was last updated, or null when there is none. */
	asOf: string | null
	source: string | null
	/** The amount in the chosen currency, or null when nothing can price it. */
	fiatOf: (value: number, asset: Asset) => number | null
}

const KEY = "rinde.currency"

const RatesContext = createContext<Rates | null>(null)

/** A currency the server has never offered is not one we can price with. */
function stored(): string {
	try {
		const seen = window.localStorage.getItem(KEY)
		return seen && /^[a-z]{3}$/.test(seen) ? seen : "usd"
	} catch {
		/* Private browsing and blocked storage both throw here. The dollar is
		   a working default, so this is not worth failing a page over. */
		return "usd"
	}
}

export function RatesProvider({ children }: { children: ReactNode }) {
	const [quote, setQuote] = useState<Quote | null>(null)
	const [currency, setChosen] = useState(stored)
	/* The account is the real home of this choice, so it follows a person to
	   a new phone. Local storage is still written, because it is what the
	   first paint can read before the account has loaded, and what a signed
	   out visitor has. */
	const { savedCurrency } = useAccount()

	useEffect(() => {
		if (savedCurrency) setChosen(savedCurrency)
	}, [savedCurrency])

	useEffect(() => {
		let alive = true

		const read = async () => {
			try {
				const next = await call<Quote>("/v1/prices")
				if (alive && next.ok) setQuote(next)
			} catch {
				/* No price is a state the screens know how to show, so a
				   failure here leaves the last good quote in place and the
				   balances in their own asset. */
			}
		}

		void read()
		/* The server caches for a minute. Asking every five keeps a long
		   lived tab from drifting a whole session behind the market without
		   making the page busy. */
		const again = window.setInterval(read, 5 * 60_000)
		return () => {
			alive = false
			window.clearInterval(again)
		}
	}, [])

	const setCurrency = useCallback((next: string) => {
		setChosen(next)
		try {
			window.localStorage.setItem(KEY, next)
		} catch {
			/* It still applies for this visit, which is the part that matters
			   right now. */
		}

		/* The screen has already changed. Saving it to the account is what
		   makes it true on the next device, and a failure here is not worth
		   undoing a choice in front of somebody: the local copy still holds,
		   and the next change tries again. */
		void call("/v1/me/currency", {
			method: "PATCH",
			body: { currency: next },
		}).catch(() => {})
	}, [])

	const fiatOf = useCallback(
		(value: number, asset: Asset) => {
			const rate = quote?.prices[asset]?.[currency]
			if (rate === undefined || !Number.isFinite(value)) return null
			return value * rate
		},
		[quote, currency],
	)

	const value = useMemo<Rates>(
		() => ({
			currency,
			setCurrency,
			currencies: quote?.currencies ?? [],
			asOf: quote?.asOf ?? null,
			source: quote?.source ?? null,
			fiatOf,
		}),
		[currency, setCurrency, quote, fiatOf],
	)

	return <RatesContext.Provider value={value}>{children}</RatesContext.Provider>
}

export function useRates() {
	const found = useContext(RatesContext)
	if (!found) throw new Error("useRates needs a RatesProvider above it")
	return found
}
