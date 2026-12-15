import { serve } from "@hono/node-server"
import { createApp } from "./app.js"
import { env } from "./env.js"
import { migrate } from "./migrate.js"

/**
 * Node entry point.
 *
 * Migrations run at boot. On a single service that is the simplest correct
 * thing: the process will not serve a request against a schema it has not
 * brought up to date.
 */
await migrate()

serve({ fetch: createApp().fetch, port: env.port }, (info) => {
	console.log(`Rinde API on http://localhost:${info.port}`)
})
