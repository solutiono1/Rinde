import { serve } from "@hono/node-server"
import { startArrivalCron } from "./arrivals/cron.js"
import { createApp } from "./app.js"
import { env } from "./env.js"
import { assertVenue } from "./fund/index.js"
import { migrate } from "./migrate.js"
import { startRetentionSweep } from "./retention.js"

/**
 * Node entry point.
 *
 * Migrations run at boot. On a single service that is the simplest correct
 * thing: the process will not serve a request against a schema it has not
 * brought up to date.
 *
 * The venue is settled here too, before anything can ask for it, so a build
 * configured to send real money to a development stand-in refuses to start
 * instead of finding out one payment in.
 */
assertVenue()
await migrate()

serve({ fetch: createApp().fetch, port: env.port }, (info) => {
	console.log(`Rinde API on http://localhost:${info.port}`)
	/* The watchers are the primary signal and this is the net behind them.
	   Off unless it is switched on, because polling four chains on a timer is
	   a decision and not a default. */
	startArrivalCron()
	/* The privacy policy names how long a session row and a signing row
	   live. This is what makes those sentences true. */
	startRetentionSweep()
})
