import { Hono } from "hono"
import { CCTP_TODO, corridor } from "../arrivals/cctp.js"
import { houseStanding } from "../arrivals/gas.js"
import { listArrivals } from "../arrivals/jobs.js"
import { doorsFor, runArrivals } from "../arrivals/router.js"
import { ARRIVAL_STAGE, type ArrivalJob } from "../arrivals/types.js"
import { chainInfo, SOURCE_CHAINS } from "../chains.js"
import { env } from "../env.js"
import { requireSession, type AppEnv } from "../middleware.js"

/**
 * Money arriving.
 *
 * `GET /` is the tracker: real rows out of `arrival_jobs`, with a stage a
 * person can read. It is what replaces the timer the tracker screen used to
 * run on, which showed a progress bar that knew nothing.
 *
 * `POST /check` asks the chains now. The screen calls it when it opens, and
 * the safety net calls the same code on a schedule. Nothing here signs, so
 * there is no PIN: looking at a public chain is not an action on anybody's
 * money.
 */

function toRow(job: ArrivalJob) {
	const info = chainInfo(job.sourceChain)
	return {
		id: job.id,
		chain: job.sourceChain,
		chainLabel: info.label,
		asset: job.asset,
		amount: job.amount,
		state: job.state,
		stage: ARRIVAL_STAGE[job.state],
		detail: job.detail,
		/* The explorer link is the proof. A tracker nobody can check against
		   the chain is a progress bar with extra steps. */
		explorer: info.explorer[job.network],
		creditRef: job.creditRef,
		investRef: job.investRef,
		seenAt: job.seenAt,
		updatedAt: job.updatedAt,
		done: job.doneAt !== null,
	}
}

export function arrivalRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	/** The tracker. Real rows, no timers. */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const jobs = await listArrivals(session.accountId)
		return c.json({
			arrivals: jobs.map(toRow),
			open: jobs.filter((job) => job.doneAt === null).length,
		})
	})

	/** Where to send money, per chain. Made on first ask and never again. */
	app.get("/doors", async (c) => {
		const session = c.get("session")!
		return c.json({
			network: env.network,
			doors: await doorsFor(session.accountId),
			corridor: {
				name: "Circle CCTP",
				note: "Dollars are burned on the chain they landed on and minted on Stellar, so nothing wrapped and no bridge's own solvency in between.",
				/* Read off the chain table, so a chain added there shows up
				   here instead of being wired in two places and forgotten in
				   one. */
				routes: SOURCE_CHAINS.map(corridor),
				/* An empty gas key stops every transfer out of that chain, so
				   it is reported here rather than discovered when one stops.
				   The address is public and the balance is public; there is
				   nothing here a person could not read off the chain. */
				gas: await Promise.all(
					SOURCE_CHAINS.filter((chain) => chainInfo(chain).kind === "evm").map((chain) =>
						houseStanding(chain, env.network),
					),
				),
				missing: CCTP_TODO,
			},
		})
	})

	/**
	 * Asks every chain what landed, then moves whatever was found.
	 *
	 * Safe to call as often as a screen likes. A sighting that already has a
	 * job creates nothing and a job only moves from where it was.
	 */
	app.post("/check", async (c) => {
		const session = c.get("session")!
		const { reports, driven } = await runArrivals(session.accountId)
		const jobs = await listArrivals(session.accountId)
		return c.json({
			checked: reports,
			driven,
			arrivals: jobs.map(toRow),
		})
	})

	return app
}
