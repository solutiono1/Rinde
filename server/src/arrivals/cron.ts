import { sql } from "../db.js"
import { env } from "../env.js"
import { driveJob, runArrivals } from "./router.js"
import { stalledJobs } from "./jobs.js"
import { setting } from "../lib/setting.js"

/**
 * The safety net.
 *
 * The router is event driven and that is the right shape: money lands, a
 * watcher sees it, the job runs. But a watcher runs inside a process, and a
 * process can be restarted, rate limited, or down for a minute, and an
 * arrival missed that way is money sitting in cash that nobody will ever
 * think to ask about.
 *
 * So this runs behind it. Two passes, deliberately different.
 *
 * The stalled pass picks up jobs that stopped moving mid-leg, which is what a
 * crash leaves behind. It is cheap: one indexed query, then one leg per job.
 *
 * The watch pass asks the chains again for accounts that have been quiet. It
 * is not cheap, so it is spread over a window rather than run on everybody at
 * once, and it is the pass to turn off first if an RPC bill shows up.
 *
 * Neither pass can do harm by running twice. That is not luck: it is the
 * unique index on a sighting and the state check on a move.
 */

/** How long a job can sit mid-leg before the net treats it as stuck. */
const STALLED_AFTER_SECONDS = 120

/** Accounts per watch pass. A cap, so one pass cannot run away. */
const WATCH_BATCH = 25

export type SweepReport = { stalled: number; watched: number; found: number }

/** Jobs that stopped moving and should not have. */
export async function catchStalled(): Promise<number> {
	const stuck = await stalledJobs(STALLED_AFTER_SECONDS)
	let moved = 0
	for (const job of stuck) {
		try {
			const after = await driveJob(job)
			if (after.state !== job.state) moved += 1
		} catch (error) {
			/* One bad job does not stop the net. The row keeps its state and
			   the next pass tries it again. */
			console.error(`[arrivals] could not drive ${job.id}`, error)
		}
	}
	return moved
}

/**
 * Accounts whose doors have not been looked at recently.
 *
 * Ordered by how long ago, so the quietest address is first and nobody is
 * starved by a busy one.
 */
async function quietest(limit: number): Promise<string[]> {
	const rows = await sql<{ account_id: string }>(
		`select a.account_id, min(w.checked_at) as oldest
		 from chain_accounts a
		 left join watch_marks w
		 	on w.account_id = a.account_id
		 	and w.chain = a.chain
		 	and w.network = a.network
		 where a.network = $1
		 group by a.account_id
		 order by oldest asc nulls first
		 limit $2`,
		[env.network, limit],
	)
	return rows.map((row) => row.account_id)
}

export async function sweepArrivals(): Promise<SweepReport> {
	const stalled = await catchStalled()

	const accounts = await quietest(WATCH_BATCH)
	let found = 0
	for (const accountId of accounts) {
		try {
			const { reports } = await runArrivals(accountId)
			found += reports.reduce((total, report) => total + report.found, 0)
		} catch (error) {
			console.error(`[arrivals] could not watch ${accountId}`, error)
		}
	}

	return { stalled, watched: accounts.length, found }
}

let timer: NodeJS.Timeout | null = null
let running = false

/**
 * Starts the net, or says why it did not.
 *
 * Off unless `ARRIVALS_CRON_SECONDS` is set, because a process that polls
 * four chains on a timer should be switched on deliberately. One pass at a
 * time: `running` is the guard, so a slow pass delays the next one rather
 * than stacking on top of it.
 */
export function startArrivalCron(log: (line: string) => void = console.log) {
	const seconds = Number(setting("ARRIVALS_CRON_SECONDS") ?? 0)
	if (!Number.isFinite(seconds) || seconds <= 0) {
		log("[arrivals] safety net off. Set ARRIVALS_CRON_SECONDS to turn it on.")
		return null
	}
	if (timer) return timer

	const tick = async () => {
		if (running) return
		running = true
		try {
			const report = await sweepArrivals()
			if (report.stalled || report.found) {
				log(
					`[arrivals] net: ${report.found} new, ${report.stalled} unstuck, ${report.watched} accounts`,
				)
			}
		} catch (error) {
			console.error("[arrivals] the net itself failed", error)
		} finally {
			running = false
		}
	}

	timer = setInterval(() => void tick(), Math.max(seconds, 15) * 1000)
	/* Node should not stay alive for this alone. */
	timer.unref()
	log(`[arrivals] safety net every ${Math.max(seconds, 15)}s`)
	return timer
}

export function stopArrivalCron() {
	if (timer) clearInterval(timer)
	timer = null
}
