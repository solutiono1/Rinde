import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import { env } from "../env.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"
import { buyStock, heldStock, spendStock, StockRefused } from "../stock-trade.js"
import { quoteStock, stockFor } from "../stocks.js"

/**
 * Holding a share, and spending it without selling it first.
 *
 * One read and two gated moves, in the shape the fund routes already use. The
 * read never signs; buying and spending both go through the PIN, because both
 * move money on purpose.
 *
 * The read carries a disclosure string, and every screen that shows a number
 * from here shows that string with it. The asset is one Rinde minted on the
 * testnet and nothing stands behind it, so saying so is not a footnote to be
 * tucked away: it travels with the balance.
 */

const AMOUNT = z.string().min(1).max(30)

const DISCLOSURE =
	"A test share Rinde issued on the Stellar testnet. It is not a real security, nothing backs it, and no oracle prices it."

function refusal(error: unknown) {
	if (error instanceof StockRefused) return { error: error.message }
	return null
}

export function stockRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	/** What is held, and what the book is paying for it. */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const stock = stockFor(env.network)
		if (!stock) {
			return c.json({ configured: false, note: "This network has no test share." })
		}

		const account = await findChainAccount(session.accountId, "stellar", env.network)
		const [held, quote] = await Promise.all([
			account ? heldStock(account) : Promise.resolve(0),
			quoteStock(env.network),
		])

		return c.json({
			configured: true,
			asset: { code: stock.code, issuer: stock.issuer, label: stock.label },
			held: held.toFixed(7),
			quote: {
				bid: quote.bid === null ? null : quote.bid.toFixed(7),
				ask: quote.ask === null ? null : quote.ask.toFixed(7),
			},
			/* What the holding is worth if sold right now, which is the only
			   number a person actually cares about and the one most likely to
			   be quietly wrong if each screen works it out for itself. */
			worth: quote.bid === null ? null : (held * quote.bid).toFixed(7),
			disclosure: DISCLOSURE,
		})
	})

	/** Buying the share with XLM already in the account. */
	app.post("/buy", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200), amount: AMOUNT })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Say how much to put in." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const amount = Number(body.data.amount).toFixed(7)
		if (!(Number(amount) > 0)) return c.json({ error: "Enter an amount above zero." }, 400)

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"stock.buy",
			actionHash("stock.buy", { amount }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		try {
			const done = await buyStock(account, amount, meta(c))
			return c.json({ spent: amount, hash: done.hash })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/**
	 * Paying someone an exact amount of XLM out of the share.
	 *
	 * The amount in the grant is what the other person receives, not what the
	 * share costs, because the amount received is the thing the person meant
	 * and the only one they can check on a screen. What it cost comes back in
	 * the answer, read off the account after the fact.
	 */
	app.post("/spend", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				destination: z.string().min(1).max(120),
				amount: AMOUNT,
				memo: z.string().max(28).optional(),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give an address and an amount." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const destination = body.data.destination.trim().toUpperCase()
		const amount = Number(body.data.amount).toFixed(7)
		if (!(Number(amount) > 0)) return c.json({ error: "Enter an amount above zero." }, 400)
		if (destination === account.publicKey) {
			return c.json({ error: "That is your own address." }, 400)
		}

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"stock.spend",
			actionHash("stock.spend", { destination, amount }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		try {
			const done = await spendStock(
				account,
				{ destination, amount, memo: body.data.memo },
				meta(c),
			)
			return c.json({ paid: amount, sold: done.sold, hash: done.hash })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	return app
}
