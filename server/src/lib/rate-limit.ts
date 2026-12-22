import { one } from "../db.js"

/**
 * A fixed window counter, in Postgres.
 *
 * SECURITY.md section 5.6 wants sign-in counted, and the deployed shape is
 * many short-lived workers, where an in-memory counter counts almost nothing.
 * One upsert per attempt is cheap, and the row tells the truth across every
 * instance.
 *
 * Fixed windows let through up to twice the limit across a boundary. That is
 * the known cost of the simplest correct thing, and at these limits it is the
 * difference between 10 tries and 20, not between safe and not.
 */

export type Verdict = { ok: true } | { ok: false; retryAfterSeconds: number }

export async function take(
	bucket: string,
	limit: number,
	windowSeconds: number,
	now = new Date(),
): Promise<Verdict> {
	const ms = windowSeconds * 1000
	const windowStart = new Date(Math.floor(now.getTime() / ms) * ms)

	const row = await one<{ count: number }>(
		`insert into rate_limits (bucket, window_start, count)
		 values ($1, $2, 1)
		 on conflict (bucket, window_start)
		 do update set count = rate_limits.count + 1
		 returning count`,
		[bucket, windowStart],
	)

	const count = row?.count ?? 1
	if (count <= limit) return { ok: true }

	const retryAfterSeconds = Math.max(
		1,
		Math.ceil((windowStart.getTime() + ms - now.getTime()) / 1000),
	)
	return { ok: false, retryAfterSeconds }
}

/** Rows from windows nobody is counting any more. */
export async function sweep() {
	const rows = await one<{ gone: string }>(
		`with removed as (
			delete from rate_limits where window_start < now() - interval '1 day'
			returning 1
		 )
		 select count(*)::text as gone from removed`,
	)
	return Number(rows?.gone ?? 0)
}
