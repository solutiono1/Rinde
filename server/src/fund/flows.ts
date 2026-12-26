import { one, sql } from "../db.js"
import type { Network } from "../custody/types.js"

/**
 * The record of what a person actually put into the venue.
 *
 * Blend pays interest by moving the share price, not by handing out a second
 * balance, so "what is this worth now" is the only figure the chain will give
 * us. Earned is that worth minus what was put in, and what was put in is only
 * knowable from our own side. These rows are it.
 *
 * Written after the ledger has accepted the movement, never before. A row that
 * described a transaction that failed would overstate the principal and so
 * understate the earnings, which is the wrong direction to be wrong in.
 */
export async function recordFlow(input: {
	accountId: string
	network: Network
	venue: string
	direction: "in" | "out"
	amount: string
	hash: string
}) {
	await sql(
		`insert into fund_flows (account_id, network, venue, direction, amount, hash)
		 values ($1, $2, $3, $4, $5, $6)
		 on conflict (hash, direction) do nothing`,
		[input.accountId, input.network, input.venue, input.direction, input.amount, input.hash],
	)
}

/**
 * What the person is still in for: everything paid in, less everything taken
 * out. It can go negative, which is not an error. Somebody who deposited 100,
 * watched it grow, and took 120 back out is in for minus 20, and that minus 20
 * is exactly their profit so far.
 */
export async function netPrincipal(
	accountId: string,
	network: Network,
	venue: string,
): Promise<number | null> {
	const row = await one<{ paid: string | null; taken: string | null; moves: string }>(
		`select
			sum(amount) filter (where direction = 'in')  as paid,
			sum(amount) filter (where direction = 'out') as taken,
			count(*) as moves
		 from fund_flows
		 where account_id = $1 and network = $2 and venue = $3`,
		[accountId, network, venue],
	)
	/* No movements at all means we have nothing to measure against, which is
	   a different thing from having earned nothing, and the screen says so. */
	if (!row || Number(row.moves) === 0) return null
	return Number(row.paid ?? 0) - Number(row.taken ?? 0)
}
