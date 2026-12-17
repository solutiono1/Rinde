import type { Network } from "../custody/types.js"
import { sql } from "../db.js"

/**
 * The other side of a leash or a pledge.
 *
 * Both contracts index by whoever made the thing, so without this a spender
 * never sees the leash opened for them and a witness never sees the pledge
 * they are supposed to call. Nothing here is trusted as state: it answers
 * "which ids should I ask the ledger about", and the ledger answers the rest.
 */

export type PartyKind = "leash" | "pledge"
export type PartyRole = "spender" | "witness" | "forfeit"

export async function noteParty(
	network: Network,
	kind: PartyKind,
	itemId: number,
	party: string,
	role: PartyRole,
): Promise<void> {
	await sql(
		`insert into contract_parties (network, kind, item_id, party, role)
		 values ($1, $2, $3, $4, $5)
		 on conflict do nothing`,
		[network, kind, itemId, party, role],
	)
}

export async function itemsFor(
	network: Network,
	kind: PartyKind,
	party: string,
	role: PartyRole,
): Promise<number[]> {
	const rows = await sql<{ item_id: number }>(
		`select item_id from contract_parties
		 where network = $1 and kind = $2 and party = $3 and role = $4
		 order by item_id desc`,
		[network, kind, party, role],
	)
	return rows.map((row) => row.item_id)
}
