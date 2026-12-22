import { sql } from "./db.js"

/**
 * Keeping things only as long as there is a reason to.
 *
 * Three tables hold personal data past the moment it was useful: the session
 * rows, which carry an IP address and a browser string; the signing log,
 * which carries the same; and the record that a deletion was asked for.
 *
 * Deleting an account takes the first two with it, because both cascade from
 * `accounts`. This is the other half: an account that stays, whose old rows
 * have no reason to. The periods are written here and in the privacy policy,
 * and the policy is the promise, so the two have to agree.
 *
 * The deletion record is deliberately not swept. It names nobody and it is
 * the only evidence that a request was honoured.
 */

/** A session is dead 30 days after it expired or was revoked. */
const SESSION_GRACE_DAYS = 30

/**
 * How long a signing attempt stays readable.
 *
 * It exists so somebody can see whether something was signed in their name,
 * which is worth half a year and is not worth forever. The IP and the browser
 * string are the sensitive part and they go with the row.
 */
const SIGNING_LOG_DAYS = 180

/** How often the sweep runs once it is started. */
const EVERY_HOURS = 6

export async function sweepSessions() {
	const rows = await sql<{ id: string }>(
		`delete from sessions
		  where expires_at < now() - make_interval(days => $1)
		     or revoked_at < now() - make_interval(days => $1)
		  returning id`,
		[SESSION_GRACE_DAYS],
	)
	return rows.length
}

export async function sweepSigningLog() {
	const rows = await sql<{ id: string }>(
		`delete from signing_log
		  where created_at < now() - make_interval(days => $1)
		  returning id`,
		[SIGNING_LOG_DAYS],
	)
	return rows.length
}

/** Everything the policy promises to forget, in one pass. */
export async function sweep() {
	const sessions = await sweepSessions()
	const signings = await sweepSigningLog()
	return { sessions, signings }
}

let timer: NodeJS.Timeout | null = null

/**
 * Runs the sweep at boot and every few hours after.
 *
 * On unless `RETENTION_SWEEP` is "off". A retention period nobody enforces is
 * a sentence in a policy rather than a fact about the database, so the
 * default here is the opposite of the arrivals net's: this one runs.
 */
export function startRetentionSweep() {
	if (process.env.RETENTION_SWEEP === "off") {
		console.log("[retention] sweep off by RETENTION_SWEEP")
		return
	}
	const run = () => {
		void sweep()
			.then(({ sessions, signings }) => {
				if (sessions || signings)
					console.log(
						`[retention] forgot ${sessions} session rows and ${signings} signing rows`,
					)
			})
			.catch((problem: unknown) => {
				console.error("[retention] sweep failed", problem)
			})
	}
	run()
	timer = setInterval(run, EVERY_HOURS * 60 * 60 * 1000)
	timer.unref()
}

export function stopRetentionSweep() {
	if (timer) clearInterval(timer)
	timer = null
}

export const RETENTION = {
	sessionGraceDays: SESSION_GRACE_DAYS,
	signingLogDays: SIGNING_LOG_DAYS,
} as const
