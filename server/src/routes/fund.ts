import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import { env } from "../env.js"
import { borrowable, fund, venueKey, venues } from "../fund/index.js"
import { BLEND_REFUSALS } from "../fund/blend.js"
import { netPrincipal, recordFlow } from "../fund/flows.js"
import { FUND_REFUSALS } from "../fund/demo.js"
import {
	BadFundSetting,
	clearFundSettings,
	fundSettings,
	FUND_DEFAULTS,
	FUND_LIMITS,
	setFundSettings,
} from "../fund/settings.js"
import { sweepIdle } from "../fund/sweep.js"
import { FundRefused, FundUnavailable } from "../fund/types.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"
import { ContractRefused, SorobanUnconfirmed, SorobanUnreachable } from "../soroban.js"
import { lookupAccount } from "../stellar.js"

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

/**
 * A contract's error number, in words.
 *
 * Each venue numbers its own refusals, so the table is picked by which one is
 * in use rather than merged: Blend's 10 and the stand-in's 10 are not the same
 * thing, and a merged table would quietly answer one with the other.
 */
function refusalsFor(): Record<number, string> {
	return venueKey() === "blend" ? BLEND_REFUSALS : FUND_REFUSALS
}

/**
 * The status that goes with a refusal.
 *
 * A pool that said no is the caller's answer to live with, a 400. Stellar
 * being out of reach is ours, a 503, and the screen can offer to try again.
 * A send whose reply was lost is a 504, because it may still have landed.
 */
export function refusalStatus(error: unknown): 400 | 503 | 504 {
	if (error instanceof SorobanUnconfirmed) return 504
	if (error instanceof SorobanUnreachable || error instanceof FundUnavailable) return 503
	return 400
}

export function refusal(error: unknown) {
	if (error instanceof ContractRefused && error.code !== null) {
		return {
			error: refusalsFor()[error.code] ?? "That did not go through. Nothing moved.",
		}
	}
	if (error instanceof FundRefused) return { error: error.message }
	if (error instanceof FundUnavailable) return { error: error.message }
	if (error instanceof SorobanUnconfirmed) return { error: error.message }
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

		const settings = await fundSettings(session.accountId)
		const base = {
			fund: productive.name,
			venue: venueKey(),
			asset: productive.asset,
			configured: productive.configured,
			note: productive.describe(),
			venues: venues(),
			float: settings.float,
			minimum: settings.minimum,
			settings,
			limits: FUND_LIMITS,
			defaults: FUND_DEFAULTS,
		}

		if (!account) {
			return c.json({ ...base, ready: false, position: null })
		}

		try {
			const position = await productive.position(account)
			/* Blend hands back only what the position is worth today. Earned
			   is that minus what the person put in, and what they put in is
			   ours to remember. Null where we have no record to measure
			   against, which the screen reports as unknown rather than as
			   nothing, because those are not the same thing. */
			const principal = await netPrincipal(
				account.accountId,
				account.network,
				venueKey(account.network),
			)
			const earned =
				principal === null ? null : (Number(position.shares) - principal).toFixed(7)
			return c.json({ ...base, ready: true, position: { ...position, earned } })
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
			if (said) return c.json(said, refusalStatus(error))
			throw error
		}
	})

	/**
	 * How much cash to keep back, and the smallest amount worth moving.
	 *
	 * No PIN. This moves nothing and sends nothing anywhere: it changes when
	 * the sweep decides to act, and the worst a wrong value can do is leave
	 * money sitting in cash, which is where it started. The PIN is for money
	 * leaving the person's control, and nothing leaves here.
	 */
	app.patch("/settings", async (c) => {
		const session = c.get("session")!
		const body = z
			.object({ float: z.number(), minimum: z.number() })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give both numbers." }, 400)

		try {
			return c.json({ settings: await setFundSettings(session.accountId, body.data) })
		} catch (error) {
			if (error instanceof BadFundSetting) return c.json({ error: error.message }, 400)
			throw error
		}
	})

	/** Back to Rinde's numbers. */
	app.delete("/settings", async (c) => {
		const session = c.get("session")!
		return c.json({ settings: await clearFundSettings(session.accountId) })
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
			await recordFlow({
				accountId: account.accountId,
				network: account.network,
				venue: venueKey(account.network),
				direction: "in",
				amount,
				hash,
			})
			return c.json({ amount, hash })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, refusalStatus(error))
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
			await recordFlow({
				accountId: account.accountId,
				network: account.network,
				venue: venueKey(account.network),
				direction: "out",
				amount,
				hash,
			})
			return c.json({ amount, hash })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, refusalStatus(error))
			throw error
		}
	})

	/**
	 * What is owed against the position, and what more could be drawn.
	 *
	 * A venue that cannot lend answers with `available: false` rather than an
	 * error, because not being able to borrow is a fact about the venue and
	 * not a fault the person should see as one.
	 */
	app.get("/loan", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const venue = borrowable()
		if (!venue) {
			return c.json({
				available: false,
				why: `${fund().name} holds a balance but has no lending market behind it, so there is nothing to borrow against.`,
			})
		}
		try {
			return c.json({ available: true, ...(await venue.loan(account)) })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, refusalStatus(error))
			throw error
		}
	})

	/** Drawing against the position instead of selling it, confirmed with the PIN. */
	app.post("/borrow", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200), amount: AMOUNT })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give an amount." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const venue = borrowable()
		if (!venue) return c.json({ error: "There is nothing to borrow against here." }, 409)

		const amount = Number(body.data.amount).toFixed(7)
		if (!(Number(amount) > 0)) return c.json({ error: "Enter an amount above zero." }, 400)

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"fund.borrow",
			actionHash("fund.borrow", { amount, asset: fund().asset }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		try {
			const hash = await venue.borrow(account, amount, { action: "fund.borrow", ...meta(c) })
			return c.json({ amount, hash, loan: await venue.loan(account) })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, refusalStatus(error))
			throw error
		}
	})

	/** Paying a loan back, confirmed with the PIN. */
	app.post("/repay", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				/* "all" clears it. Interest accrues every second, so paying
				   exactly what the screen said always leaves a few stroops
				   behind and the loan never actually closes. */
				amount: z.union([AMOUNT, z.literal("all")]),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give an amount." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const venue = borrowable()
		if (!venue) return c.json({ error: "There is nothing owed here." }, 409)

		const clearing = body.data.amount === "all"
		const amount = clearing ? "all" : Number(body.data.amount).toFixed(7)
		if (!clearing && !(Number(amount) > 0)) {
			return c.json({ error: "Enter an amount above zero." }, 400)
		}

		/* Said here, before the PIN is spent. Left to the pool it comes back as a
		   token error that reads like it is about what the person has lent. A
		   read that fails is not a reason to refuse, so the pool decides then. */
		const holds = await lookupAccount(account.publicKey, account.network).catch(() => null)
		const usdc = Number(holds?.balances.find((b) => b.asset === "USDC")?.amount ?? 0)
		if (holds && !clearing && usdc < Number(amount)) {
			return c.json(
				{ error: `You hold ${usdc.toFixed(2)} USDC. A loan is paid back in USDC.` },
				409,
			)
		}

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"fund.repay",
			actionHash("fund.repay", { amount, asset: fund().asset }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		try {
			const hash = await venue.repay(account, amount, { action: "fund.repay", ...meta(c) })
			return c.json({ amount, hash, loan: await venue.loan(account) })
		} catch (error) {
			const said = refusal(error)
			if (said) return c.json(said, refusalStatus(error))
			throw error
		}
	})

	return app
}
