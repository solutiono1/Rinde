import { Hono } from "hono"
import { nameFor, NoSuchPerson, resolvePerson } from "../contracts/people.js"
import { env } from "../env.js"
import { take } from "../lib/rate-limit.js"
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
 *
 * It is still a map from handles to addresses, and one signed-in account
 * asking a thousand times is how that map gets copied. Sending needs a few
 * lookups, not a few thousand, so the few thousand are refused.
 */
const LOOKUPS = { limit: 60, windowSeconds: 60 }

export function peopleRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	app.get("/:who", async (c) => {
		const session = c.get("session")!
		const limited = await take(
			`people:${session.accountId}`,
			LOOKUPS.limit,
			LOOKUPS.windowSeconds,
		)
		if (!limited.ok) {
			return c.json(
				{
					error: "That is a lot of looking up. Wait a moment.",
					retryAfter: limited.retryAfterSeconds,
				},
				429,
			)
		}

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
