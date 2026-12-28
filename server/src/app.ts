import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { secureHeaders } from "hono/secure-headers"
import { cors } from "hono/cors"
import { custodian } from "./custody/index.js"
import { fund } from "./fund/index.js"
import { pool } from "./db.js"
import { env } from "./env.js"
import { moonpayConfig } from "./offramp/moonpay.js"
import { checkAvailability } from "./handles.js"
import { sameOrigin, withSession, type AppEnv } from "./middleware.js"
import { authRoutes } from "./routes/auth.js"
import { custodyRoutes } from "./routes/custody.js"
import { arrivalRoutes } from "./routes/arrivals.js"
import { moonpayWebhookRoutes, offrampRoutes } from "./routes/offramp.js"
import { fundRoutes } from "./routes/fund.js"
import { stockRoutes } from "./routes/stocks.js"
import { leashRoutes } from "./routes/leash.js"
import { pledgeRoutes } from "./routes/pledge.js"
import { splitRoutes } from "./routes/split.js"
import { meRoutes } from "./routes/me.js"
import { emailRoutes } from "./routes/email.js"
import { peopleRoutes } from "./routes/people.js"
import { priceRoutes } from "./routes/prices.js"

/**
 * The HTTP surface.
 *
 * Hono because it runs unchanged on Node now and on Cloudflare Workers later,
 * which is where ARCHITECTURE.md section 6 puts this service. Routes are
 * versioned from the first one, so the browser app never has to guess which
 * shape it is talking to.
 */

export const MAX_BODY_BYTES = 64 * 1024

export function createApp() {
	const app = new Hono<AppEnv>()

	/* Nothing Rinde is sent comes near this. Without it, one request carrying
	   megabytes of text is parsed on the only thread there is, and everybody
	   else waits for it to finish. */
	app.use(
		"*",
		bodyLimit({
			maxSize: MAX_BODY_BYTES,
			onError: (c) => c.json({ error: "That is too much to send at once." }, 413),
		}),
	)

	/* This is an API: every answer is JSON and nothing here is ever meant to
	   be rendered, embedded or sniffed as something else. HSTS matters most,
	   because the session cookie rides HTTPS and one plain-HTTP request is
	   all it takes to hand it over. Only sent where the API is itself on
	   HTTPS, since promising it over plain HTTP locks out local development
	   for six months. */
	app.use(
		"*",
		secureHeaders({
			strictTransportSecurity: env.secureCookie
				? "max-age=15552000; includeSubDomains"
				: false,
			xFrameOptions: "DENY",
			xContentTypeOptions: "nosniff",
			referrerPolicy: "no-referrer",
			contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
		}),
	)

	/* The browser sends the session cookie, so the origin has to be named
	   exactly and credentials allowed. A wildcard would not carry it. */
	app.use(
		"/v1/*",
		cors({
			origin: env.appOrigin,
			credentials: true,
			allowHeaders: ["Content-Type"],
			allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
		}),
	)
	app.use("/v1/*", sameOrigin)
	app.use("/v1/*", withSession)

	app.get("/v1/health", async (c) => {
		try {
			await pool.query("select 1")
			/* Which integrations are actually switched on, so that is a
			   thing somebody reads off the deployment rather than infers
			   from the code. Each is a boolean about configuration, never a
			   key or any part of one. */
			return c.json({
				ok: true,
				db: "up",
				google: env.google !== null,
				email: env.resendApiKey !== null,
				offramp: moonpayConfig() !== null,
				network: env.network,
				custodian: custodian().name,
				fund: fund().name,
			})
		} catch {
			return c.json({ ok: false, db: "down" }, 503)
		}
	})

	/**
	 * Is this handle free?
	 *
	 * The browser asks this while you type. It is also the only honest answer
	 * about a name, because the browser cannot see the registry. The reply
	 * carries suggestions when the name is gone, so a dead end never reaches
	 * the screen.
	 */
	app.get("/v1/handles/:handle", async (c) => {
		return c.json(await checkAvailability(c.req.param("handle")))
	})

	app.route("/v1/auth", authRoutes())
	app.route("/v1/me", meRoutes())
	app.route("/v1/custody", custodyRoutes())
	app.route("/v1/fund", fundRoutes())
	app.route("/v1/stocks", stockRoutes())
	app.route("/v1/arrivals", arrivalRoutes())
	app.route("/v1/offramp", offrampRoutes())
	app.route("/v1/people", peopleRoutes())
	app.route("/v1/prices", priceRoutes())
	app.route("/v1/leash", leashRoutes())
	app.route("/v1/pledge", pledgeRoutes())
	app.route("/v1/split", splitRoutes())

	/* Outside /v1, because everything in there is the browser's API and is
	   guarded by an origin check. MoonPay is a server: no origin, no cookie,
	   and a signature instead. */
	app.route("/webhooks/moonpay", moonpayWebhookRoutes())
	/* Outside /v1 and outside the same origin check: this is a link in
	   somebody's inbox, and it has to work from any mail client. */
	app.route("/email", emailRoutes())

	app.notFound((c) => c.json({ error: "Not found." }, 404))

	app.onError((error, c) => {
		console.error(error)
		return c.json({ error: "Something went wrong on our side." }, 500)
	})

	return app
}
