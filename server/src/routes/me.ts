import { Hono } from "hono"
import { z } from "zod"
import { CURRENCIES } from "../prices/index.js"
import { findById, setName, setDisplayCurrency } from "../accounts.js"
import { findChainAccount } from "../chain-accounts.js"
import { consentFor, noteDeletion, setNews, TERMS_VERSION, wantsNews } from "../consent.js"
import { sql } from "../db.js"
import { env } from "../env.js"
import { fund } from "../fund/index.js"
import { FundUnavailable } from "../fund/types.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { HandleUnavailable, claimHandle, handleFor } from "../handles.js"
import { spendableCash } from "../fund/spend.js"
import { lookupAccount } from "../stellar.js"
import { requireSession, type AppEnv } from "../middleware.js"
import { clearedCookie } from "../sessions.js"

/**
 * Who you are, according to the cookie.
 *
 * This is the call the browser makes on load. It replaces the account the app
 * used to keep in localStorage, which anybody could edit; this answer is the
 * server reading its own session row.
 */

export function meRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	app.get("/", async (c) => {
		const session = c.get("session")!
		const account = await findById(session.accountId)
		if (!account) return c.json({ error: "Sign in first." }, 401)

		return c.json({
			account,
			handle: await handleFor(account.id),
			session: { id: session.id, expiresAt: session.expiresAt },
			consent: { ...(await consentFor(account.id)), version: TERMS_VERSION },
			news: await wantsNews(account.id),
		})
	})

	/**
	 * Mail that is not about your own account.
	 *
	 * Off until somebody turns it on, and off again the moment they say so,
	 * here or from the link in the footer of any such mail.
	 */
	/**
	 * Deleting the account, for real.
	 *
	 * Everything tied to it goes with it: the keys, the sessions, the PIN,
	 * the arrival jobs, the sales. The handle is released so somebody else
	 * can take it. What is kept is a single row saying a deletion happened
	 * and when, with no email and no name in it, because an audit has to be
	 * able to see the request was honoured.
	 *
	 * It asks for the PIN, like anything else that cannot be undone.
	 */
	app.delete("/", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Confirm with your PIN first." }, 400)

		const session = c.get("session")!

		const money = await moneyLeft(session.accountId)
		if (money?.blocked) {
			await noteDeletion(session.accountId, "refused", money.why)
			return c.json({ error: money.why }, 409)
		}

		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"account.delete",
			actionHash("account.delete", { account: session.accountId }),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		/* The handle is let go by hand: its foreign key sets null on delete,
		   which would leave the name taken by nobody. */
		await sql(
			"update handles set released_at = now(), account_id = null where account_id = $1",
			[session.accountId],
		)
		if (money?.address) {
			await sql("delete from contract_parties where party = $1", [money.address])
		}
		await sql("delete from accounts where id = $1", [session.accountId])
		await noteDeletion(session.accountId, "done", "asked for by the account holder")

		c.header("Set-Cookie", clearedCookie())
		return c.json({ deleted: true })
	})

	app.patch("/mail", async (c) => {
		const body = z
			.object({ news: z.boolean() })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Say yes or no." }, 400)

		const session = c.get("session")!
		await setNews(session.accountId, body.data.news)
		return c.json({ news: body.data.news })
	})

	/**
	 * The currency balances are read in.
	 *
	 * Checked against the list the price source actually carries, so the
	 * account can never hold a currency the app would then fail to price.
	 * It is a display choice and moves no money, so it asks for no PIN.
	 */
	app.patch("/currency", async (c) => {
		const body = z
			.object({ currency: z.enum(CURRENCIES) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) {
			return c.json({ error: "That is not a currency Rinde can price." }, 400)
		}

		const session = c.get("session")!
		await setDisplayCurrency(session.accountId, body.data.currency)
		return c.json({ currency: body.data.currency })
	})

	app.patch("/", async (c) => {
		const body = z
			.object({ name: z.string().trim().min(1).max(80) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give a name to use." }, 400)

		const session = c.get("session")!
		await setName(session.accountId, body.data.name)
		return c.json({ account: await findById(session.accountId) })
	})

	/**
	 * Claims the handle.
	 *
	 * The unique index decides, not the check in front of it, so two people
	 * racing for the same free name both get an answer and only one gets the
	 * name. The loser gets the same shape of reply as anyone who typed a name
	 * that was already gone, suggestions included.
	 */
	app.post("/handle", async (c) => {
		const body = z
			.object({ handle: z.string().min(1).max(40) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Pick a handle." }, 400)

		const session = c.get("session")!
		try {
			const handle = await claimHandle(session.accountId, body.data.handle)
			return c.json({ handle }, 201)
		} catch (error) {
			if (error instanceof HandleUnavailable) {
				return c.json(error.reason, 409)
			}
			throw error
		}
	})

	return app
}

/**
 * What stands in the way of deleting an account.
 *
 * The key is destroyed with the account, so money still on chain would be
 * money nobody can ever reach again. Refusing is the only honest answer, and
 * it has to name the amount so the person can go and move it.
 */
type Standing =
	| { blocked: true; why: string }
	| { blocked: false; address: string }

async function moneyLeft(accountId: string): Promise<Standing | null> {
	const account = await findChainAccount(accountId, "stellar", env.network)
	if (!account) return null

	const onChain = await lookupAccount(account.publicKey, env.network)

	let earning = 0
	try {
		earning = Number((await fund().position(account)).shares)
	} catch (error) {
		if (error instanceof FundUnavailable) {
			return { blocked: true, why: "The venue could not be reached, so what is earning cannot be checked. Try again in a moment." }
		}
		throw error
	}

	/* The headroom only applies once there is a position to redeem from, so
	   what is shown as cash is what can actually be spent without stranding
	   the rest behind a fee the account cannot pay. */
	const cash = spendableCash(onChain.balances, earning)

	/* A funded Stellar account cannot go to zero: the base reserve stays
	   locked whatever happens. Below a tenth of an XLM of spendable cash is
	   as empty as an account gets. */
	if (cash > 0.1 || earning > 0) {
		const parts = []
		if (cash > 0.1) parts.push(`${cash.toFixed(7)} XLM in your balance`)
		if (earning > 0) parts.push(`${earning.toFixed(7)} XLM at work`)
		return {
			blocked: true,
			why: `There is still ${parts.join(" and ")}. Move it out first: deleting the account destroys the key, and nobody can reach it after that.`,
		}
	}
	return { blocked: false, address: account.publicKey }
}
