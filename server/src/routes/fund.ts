import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import { env } from "../env.js"
import { fund } from "../fund/index.js"
import { FUND_REFUSALS } from "../fund/demo.js"
import { sweepIdle, FLOAT, MINIMUM } from "../fund/sweep.js"
import { FundUnavailable } from "../fund/types.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"
import { ContractRefused, SorobanUnreachable } from "../soroban.js"

/**
 * The productive balance.
 *
 * One read, one automatic sweep, and two gated moves. The read is the one the
 * Earn screen uses and it never signs anything; the sweep is how money starts
 * earning without anybody pressing a button; the deposit and redeem endpoints
 * are there for somebody who wants to move a specific amount by hand, and those
 * go through the PIN like everything else that signs on purpose.
 *
 * Redeeming to fund a payment is not here. It happens inside the payment, under
 * the payment's own grant, because it is part of that payment and not a
 * separate thing the person has to think about.
 */

const AMOUNT = z.string().min(1).max(30)

function refusal(error: unknown) {
	if (error instanceof ContractRefused && error.code !== null) {
		return { error: FUND_REFUSALS[error.code] ?? "The fund would not accept that." }
	}
	if (error instanceof FundUnavailable) return { error: error.message }
	if (error instanceof SorobanUnreachable) {
		return { error: "Could not reach Stellar just now. Nothing moved." }
	}
	return null
}

export function fundRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	/**
	 * What is earning, and at what rate.
	 *
	 * The rate is split into what the fund pays and what Rinde keeps, because
	 * Rinde does keep some and a number on screen that hides that is a lie.
	 */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const productive = fund()
		const account = await findChainAccount(session.accountId, "stellar", env.network)

		const base = {
			fund: productive.name,
			asset: productive.asset,
			configured: productive.configured,
			note: productive.describe(),
			float: FLOAT,
			minimum: MINIMUM,
		}

		if (!account) {
			return c.json({ ...base, ready: false, position: null })
		}

		try {
			return c.json({ ...base, ready: true, position: await productive.position(account) })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json({ ...base, ready: false, position: null, ...said })
			throw error
		}
	})

	/**
	 * Puts idle cash to work. No PIN, and `fund/sweep.ts` says why at length.
	 *
	 * Safe to call repeatedly: with nothing idle it moves nothing and says so.
	 */
	app.post("/sweep", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			return c.json(await sweepIdle(account, meta(c)))
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/** A deposit of a specific amount, confirmed with the PIN. */
	app.post("/deposit", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200), amount: AMOUNT })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give an amount." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const amount = Number(body.data.amount).toFixed(7)
		if (!(Number(amount) > 0)) return c.json({ error: "Enter an amount above zero." }, 400)

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"fund.deposit",
			actionHash("fund.deposit", { amount, asset: fund().asset }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		try {
			const hash = await fund().deposit(account, amount, { action: "fund.deposit", ...meta(c) })
			return c.json({ amount, hash })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/** Taking an amount back out to cash, confirmed with the PIN. */
	app.post("/redeem", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200), amount: AMOUNT })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give an amount." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const amount = Number(body.data.amount).toFixed(7)
		if (!(Number(amount) > 0)) return c.json({ error: "Enter an amount above zero." }, 400)

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"fund.redeem",
			actionHash("fund.redeem", { amount, asset: fund().asset }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		try {
			const hash = await fund().redeem(account, amount, { action: "fund.redeem", ...meta(c) })
			return c.json({ amount, hash })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	return app
}
