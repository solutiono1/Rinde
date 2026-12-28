import { Hono } from "hono"
import { CURRENCIES, quote } from "../prices/index.js"
import type { AppEnv } from "../middleware.js"

/**
 * What one unit of each asset is worth, in the currencies Rinde offers.
 *
 * No session. It is public market data, the same for everybody, and the
 * sign in screen wants it too. The whole server shares one cached quote, so
 * this costs nothing per caller.
 */
export function priceRoutes() {
	const app = new Hono<AppEnv>()

	app.get("/", async (c) => {
		const now = await quote()

		/* No price is an answer, not a failure. The app reads this and shows
		   balances in their own asset, with no money figure beside them,
		   rather than a figure that came from nowhere. */
		if (!now) {
			return c.json(
				{ ok: false as const, reason: "No price source could be reached." },
				503,
			)
		}

		return c.json({
			ok: true as const,
			source: now.source,
			asOf: now.asOf,
			currencies: CURRENCIES,
			prices: now.prices,
		})
	})

	return app
}
