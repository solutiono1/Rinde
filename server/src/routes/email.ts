import { Hono } from "hono"
import { unsubscribeBy } from "../consent.js"
import { env } from "../env.js"

/**
 * The link in the footer.
 *
 * No session, because somebody reading mail is not necessarily signed in, and
 * asking them to sign in before they can stop mail they never wanted is the
 * dark pattern the rule exists to stop. The token in the link is the only
 * thing it accepts, it does one thing, and it says so.
 *
 * Both verbs work. A mail client that supports one-click posts here, and a
 * person who clicks the link gets the same result as a page they can read.
 */

export function emailRoutes() {
	const app = new Hono()

	const done = (ok: boolean) =>
		ok
			? "You will not get Rinde news again. Mail about your own account still comes, because that is how you confirm an address or hear about a sign in."
			: "That link has already been used or does not belong to anything. Nothing changed."

	app.get("/unsubscribe", async (c) => {
		const token = c.req.query("token") ?? ""
		const who = token ? await unsubscribeBy(token) : null
		/* A browser gets a page, not JSON. It is plain on purpose: this has to
		   work in any client, with no styles and no script. */
		return c.html(
			`<!doctype html><html lang="en"><head><meta charset="utf-8" />` +
				`<meta name="viewport" content="width=device-width,initial-scale=1" />` +
				`<title>Rinde mail</title></head>` +
				`<body style="font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1.5rem">` +
				`<h1 style="font-size:1.4rem">${who ? "Done" : "Nothing to do"}</h1>` +
				`<p>${done(Boolean(who))}</p>` +
				`<p><a href="${env.appOrigin}/settings">Your settings</a></p>` +
				`</body></html>`,
		)
	})

	app.post("/unsubscribe", async (c) => {
		const fromForm = (await c.req.parseBody().catch(() => null)) as
			| Record<string, unknown>
			| null
		const token =
			c.req.query("token") ?? (typeof fromForm?.token === "string" ? fromForm.token : "")
		const who = token ? await unsubscribeBy(token) : null
		return c.json({ unsubscribed: Boolean(who), message: done(Boolean(who)) })
	})

	return app
}
