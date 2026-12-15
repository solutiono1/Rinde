import { one, sql } from "./db.js"
import {
	SHAPE_MESSAGE,
	candidates,
	checkShape,
	cleanHandle,
} from "./lib/handle.js"

/**
 * The handle registry.
 *
 * Scarcity lives here, not in the rules file. A name is free when no row in
 * `handles` holds it and no row in `reserved_handles` blocks it. Everything
 * else is shape, and shape is decided before we touch the database.
 */

export type Availability =
	| { state: "free"; handle: string }
	| { state: "taken"; handle: string; message: string; suggestions: string[] }
	| { state: "reserved"; handle: string; message: string; suggestions: string[] }
	| { state: "invalid"; handle: string; message: string }

export async function checkAvailability(raw: string): Promise<Availability> {
	const handle = cleanHandle(raw)
	const problem = checkShape(handle)
	if (problem) {
		return { state: "invalid", handle, message: SHAPE_MESSAGE[problem] }
	}

	const reserved = await one<{ handle: string }>(
		"select handle from reserved_handles where handle = $1",
		[handle],
	)
	if (reserved) {
		return {
			state: "reserved",
			handle,
			message: `@${handle} is reserved.`,
			suggestions: await freeCandidates(handle),
		}
	}

	const held = await one<{ handle: string }>(
		"select handle from handles where handle = $1",
		[handle],
	)
	if (held) {
		return {
			state: "taken",
			handle,
			message: `@${handle} is taken.`,
			suggestions: await freeCandidates(handle),
		}
	}

	return { state: "free", handle }
}

/**
 * Three names near the one that is gone, checked against the database in a
 * single round trip rather than one query per candidate.
 */
export async function freeCandidates(raw: string, howMany = 3) {
	const options = candidates(raw)
	if (options.length === 0) return []

	const gone = await sql<{ handle: string }>(
		`select handle from handles where handle = any($1::text[])
		 union
		 select handle from reserved_handles where handle = any($1::text[])`,
		[options],
	)
	const blocked = new Set(gone.map((row) => row.handle))
	return options.filter((handle) => !blocked.has(handle)).slice(0, howMany)
}

export class HandleUnavailable extends Error {
	constructor(public readonly reason: Availability) {
		super(
			reason.state === "free" ? "handle is free" : (reason as { message: string }).message,
		)
	}
}

/**
 * Claims a handle for an account.
 *
 * The unique index on `handles.handle` is what actually enforces this, not the
 * check above it: two people typing the same free name at the same moment both
 * pass the check and only one survives the insert. The other gets this error,
 * which is the correct outcome and not a bug to paper over.
 */
export async function claimHandle(accountId: string, raw: string) {
	const verdict = await checkAvailability(raw)
	if (verdict.state !== "free") throw new HandleUnavailable(verdict)

	try {
		await sql(
			"insert into handles (handle, account_id) values ($1, $2)",
			[verdict.handle, accountId],
		)
	} catch (error) {
		const code = (error as { code?: string }).code
		/* 23505 is unique_violation: either the name went in the moment before
		   ours, or this account already holds one. */
		if (code === "23505") {
			throw new HandleUnavailable(await checkAvailability(verdict.handle))
		}
		throw error
	}
	return verdict.handle
}

export async function handleFor(accountId: string) {
	const row = await one<{ handle: string }>(
		"select handle from handles where account_id = $1 and released_at is null",
		[accountId],
	)
	return row?.handle ?? null
}
