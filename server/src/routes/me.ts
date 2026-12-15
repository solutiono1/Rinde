import { Hono } from "hono"
import { z } from "zod"
import { findById, setName } from "../accounts.js"
import { HandleUnavailable, claimHandle, handleFor } from "../handles.js"
import { requireSession, type AppEnv } from "../middleware.js"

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
		})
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
