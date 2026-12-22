import { one, sql } from "../db.js"
import type { Chain, Network } from "../custody/types.js"
import { newId } from "../lib/ids.js"
import type { ArrivalJob, ArrivalState, Sighting } from "./types.js"

/**
 * Reading and moving arrival jobs.
 *
 * Two rules hold the whole thing up and both are in SQL rather than in
 * judgement.
 *
 * A sighting creates at most one job, because `(source_chain, network,
 * source_ref)` is unique and the insert does nothing on conflict. A watcher
 * that runs twice, two watchers racing, or a restart halfway through a batch
 * all land on that index.
 *
 * A move only happens from the state the caller believed the job was in. The
 * update carries the expected state in its `where`, so two routers working the
 * same job cannot both advance it, and the loser is told it moved rather than
 * writing over the winner.
 */

type Row = {
	id: string
	account_id: string
	source_chain: string
	network: string
	source_ref: string
	asset: string
	amount: string
	state: string
	detail: string
	attempts: number
	liquidate_ref: string | null
	bridge_ref: string | null
	credit_ref: string | null
	invest_ref: string | null
	seen_at: Date
	updated_at: Date
	done_at: Date | null
}

const COLUMNS = `id, account_id, source_chain, network, source_ref, asset, amount,
	state, detail, attempts, liquidate_ref, bridge_ref, credit_ref, invest_ref,
	seen_at, updated_at, done_at`

function toJob(row: Row): ArrivalJob {
	return {
		id: row.id,
		accountId: row.account_id,
		sourceChain: row.source_chain as Chain,
		network: row.network as Network,
		sourceRef: row.source_ref,
		asset: row.asset,
		amount: row.amount,
		state: row.state as ArrivalState,
		detail: row.detail,
		attempts: row.attempts,
		liquidateRef: row.liquidate_ref,
		bridgeRef: row.bridge_ref,
		creditRef: row.credit_ref,
		investRef: row.invest_ref,
		seenAt: row.seen_at,
		updatedAt: row.updated_at,
		doneAt: row.done_at,
	}
}

/** The states a job stops in. Reaching one sets `done_at` and nothing else. */
const FINAL: ArrivalState[] = ["done", "blocked"]

/**
 * Records a sighting, once.
 *
 * Returns the job either way, and whether this call is what created it. The
 * caller needs to know, because a job that already existed has already been
 * acted on and must not be acted on again.
 */
export async function recordSighting(
	sighting: Sighting,
): Promise<{ job: ArrivalJob; created: boolean }> {
	const inserted = await one<Row>(
		`insert into arrival_jobs
		 	(id, account_id, source_chain, network, source_ref, asset, amount,
		 	 state, detail, credit_ref)
		 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		 on conflict (source_chain, network, source_ref) do nothing
		 returning ${COLUMNS}`,
		[
			newId("arr"),
			sighting.accountId,
			sighting.sourceChain,
			sighting.network,
			sighting.sourceRef,
			sighting.asset,
			sighting.amount,
			sighting.state,
			sighting.detail,
			sighting.creditRef ?? null,
		],
	)
	if (inserted) return { job: toJob(inserted), created: true }

	const existing = await one<Row>(
		`select ${COLUMNS} from arrival_jobs
		 where source_chain = $1 and network = $2 and source_ref = $3`,
		[sighting.sourceChain, sighting.network, sighting.sourceRef],
	)
	if (!existing) throw new Error("An arrival collided with itself and then vanished.")
	return { job: toJob(existing), created: false }
}

export type Move = {
	to: ArrivalState
	detail: string
	liquidateRef?: string
	bridgeRef?: string
	creditRef?: string
	investRef?: string
}

/**
 * Advances a job, but only from where the caller left it.
 *
 * Null means somebody else moved it first. That is not an error and it is not
 * a retry: the other caller is mid-leg and doing this again would be the
 * double spend the whole table exists to prevent.
 */
export async function moveJob(
	id: string,
	from: ArrivalState,
	move: Move,
): Promise<ArrivalJob | null> {
	const row = await one<Row>(
		`update arrival_jobs set
		 	state = $3,
		 	detail = $4,
		 	attempts = attempts + 1,
		 	liquidate_ref = coalesce($5, liquidate_ref),
		 	bridge_ref = coalesce($6, bridge_ref),
		 	credit_ref = coalesce($7, credit_ref),
		 	invest_ref = coalesce($8, invest_ref),
		 	updated_at = now(),
		 	done_at = case when $3 = any($9::text[]) then now() else null end
		 where id = $1 and state = $2
		 returning ${COLUMNS}`,
		[
			id,
			from,
			move.to,
			move.detail,
			move.liquidateRef ?? null,
			move.bridgeRef ?? null,
			move.creditRef ?? null,
			move.investRef ?? null,
			FINAL,
		],
	)
	return row ? toJob(row) : null
}

/**
 * Records that a leg failed, without moving the job.
 *
 * A leg can fail for a reason that will never clear: a key this process
 * cannot open, a venue that is gone, a chain that answers with nonsense. The
 * safety net would otherwise pick the job up every time it runs, forever, so
 * the attempt count is the thing that ends it. Past the cap the job stops at
 * `blocked` with the reason on it, which is worse for nobody and better than
 * a row that quietly retries for a week.
 */
export async function noteFailure(
	id: string,
	from: ArrivalState,
	why: string,
	maxAttempts: number,
): Promise<ArrivalJob | null> {
	const row = await one<Row>(
		`update arrival_jobs set
		 	attempts = attempts + 1,
		 	detail = $3,
		 	state = case when attempts + 1 >= $4 then 'blocked' else state end,
		 	done_at = case when attempts + 1 >= $4 then now() else done_at end,
		 	updated_at = now()
		 where id = $1 and state = $2
		 returning ${COLUMNS}`,
		[id, from, why, maxAttempts],
	)
	return row ? toJob(row) : null
}

export async function findJob(id: string): Promise<ArrivalJob | null> {
	const row = await one<Row>(`select ${COLUMNS} from arrival_jobs where id = $1`, [id])
	return row ? toJob(row) : null
}

/** What the tracker screen shows: this account's arrivals, newest first. */
export async function listArrivals(accountId: string, limit = 25): Promise<ArrivalJob[]> {
	const rows = await sql<Row>(
		`select ${COLUMNS} from arrival_jobs
		 where account_id = $1
		 order by seen_at desc
		 limit $2`,
		[accountId, Math.min(Math.max(limit, 1), 100)],
	)
	return rows.map(toJob)
}

/**
 * Jobs that have stopped moving and should not have.
 *
 * This is what the safety net sweeps up: a job mid-leg when the process died,
 * or one whose leg failed and left it where it was. `olderThanSeconds` keeps
 * the net off a job that another worker picked up a second ago.
 */
export async function stalledJobs(olderThanSeconds = 120, limit = 50): Promise<ArrivalJob[]> {
	const rows = await sql<Row>(
		`select ${COLUMNS} from arrival_jobs
		 where done_at is null
		   and updated_at < now() - make_interval(secs => $1)
		 order by updated_at asc
		 limit $2`,
		[olderThanSeconds, limit],
	)
	return rows.map(toJob)
}

/* ----------------------------------------------------------- watch marks */

/**
 * How far a watcher has read on one address.
 *
 * Kept per account per chain rather than globally, because the watchers read
 * one address at a time and a shared mark would have one slow address hold
 * every other one back.
 */
export async function readMark(
	accountId: string,
	chain: Chain,
	network: Network,
): Promise<string | null> {
	const row = await one<{ cursor: string }>(
		`select cursor from watch_marks
		 where account_id = $1 and chain = $2 and network = $3`,
		[accountId, chain, network],
	)
	return row?.cursor ?? null
}

/**
 * Moves the mark forward, and never back.
 *
 * Only written after everything before it has been recorded, so a crash
 * between the two re-reads a little rather than skipping anything. Reading
 * twice is free, because `recordSighting` is idempotent. Skipping is not.
 */
export async function writeMark(
	accountId: string,
	chain: Chain,
	network: Network,
	cursor: string,
) {
	await sql(
		`insert into watch_marks (account_id, chain, network, cursor)
		 values ($1, $2, $3, $4)
		 on conflict (account_id, chain, network) do update
		 	set cursor = excluded.cursor, checked_at = now()`,
		[accountId, chain, network, cursor],
	)
}
