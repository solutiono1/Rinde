import { Hono } from "hono"
import { nameFor, NoSuchPerson, resolvePerson } from "../contracts/people.js"
import { env } from "../env.js"
import { requireSession, type AppEnv } from "../middleware.js"

/**
 * Who a handle is, as an address.
 *
 * Every screen that names a second person needs this before it asks for the
 * PIN, because a grant is hashed against the values the call will carry and
 * one of those is the resolved address. Resolving in the browser first, and
 * sending the address, is what keeps the confirmation tied to the person it
 * was shown for: a handle that changed hands between the PIN and the send
 * would fail the hash rather than pay somebody else.
 *
 * It reveals only what the send screen reveals anyway, to somebody already
 * signed in, and nothing about the account behind the handle.
 */

export function peopleRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	app.get("/:who", async (c) => {
		try {
			const person = await resolvePerson(c.req.param("who"), env.network)
			return c.json({
				handle: person.handle ?? (await nameFor(person.address)),
				address: person.address,
				rinde: person.rinde,
			})
		} catch (error) {
			if (error instanceof NoSuchPerson) return c.json({ error: error.message }, 404)
			throw error
		}
	})

	return app
}
