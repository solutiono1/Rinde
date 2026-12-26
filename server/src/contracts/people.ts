import { StrKey } from "@stellar/stellar-sdk"
import { findChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { one, sql } from "../db.js"

/**
 * Turning what somebody typed into an address a contract can take.
 *
 * All three contracts name people by Stellar address, and nobody should
 * ever be asked to paste one. A handle is the product's whole promise, so
 * this is the one place that resolves one, and it is used by every route
 * that names a second person.
 *
 * A handle with no Stellar address yet gets one made here. That is not a
 * side effect sneaked in: a person who has signed up but never opened the
 * balance screen has no chain account, and refusing to put them on a split
 * because of an implementation detail would be Rinde's problem leaking out
 * onto somebody else.
 */

export type Person = {
	handle: string | null
	address: string
	/** True when the address belongs to a Rinde account we can sign for. */
	rinde: boolean
}

export class NoSuchPerson extends Error {}

const HANDLE = /^@?([a-z0-9_]{4,20})$/i

export async function resolvePerson(raw: string, network: Network): Promise<Person> {
	const text = raw.trim()
	if (!text) throw new NoSuchPerson("Say who.")

	/* A raw address still works. Somebody pasting one knows what they are
	   doing, and refusing it would make Rinde less useful than a wallet. */
	if (StrKey.isValidEd25519PublicKey(text.toUpperCase())) {
		const address = text.toUpperCase()
		const mine = await one<{ account_id: string }>(
			"select account_id from chain_accounts where public_key = $1",
			[address],
		)
		return { handle: null, address, rinde: Boolean(mine) }
	}

	const match = HANDLE.exec(text)
	if (!match) throw new NoSuchPerson(`${text} is not a handle or an address.`)
	const handle = match[1]!.toLowerCase()

	const row = await one<{ account_id: string }>(
		"select account_id from handles where handle = $1 and released_at is null",
		[handle],
	)
	if (!row?.account_id) throw new NoSuchPerson(`Nobody on Rinde is called ${handle}.`)

	/* Read, never create. Provisioning here meant that looking somebody up
	   generated a signing key for them, in their name, because a stranger
	   typed their handle. Anybody who has opened the app already has one;
	   anybody who has not has no address to be paid at, so there is nothing
	   to hand back and saying so is the honest answer. */
	const account = await findChainAccount(row.account_id, "stellar", network)
	if (!account) {
		throw new NoSuchPerson(`${handle} has not finished setting up their account yet.`)
	}
	return { handle, address: account.publicKey, rinde: true }
}

/** The handle behind an address, for showing a name instead of a key. */
export async function nameFor(address: string): Promise<string | null> {
	const row = await one<{ handle: string }>(
		`select h.handle
		 from chain_accounts c
		 join handles h on h.account_id = c.account_id and h.released_at is null
		 where c.public_key = $1`,
		[address],
	)
	return row?.handle ?? null
}

/**
 * Names for a batch of addresses, in one query.
 *
 * A split with twenty members would otherwise be twenty round trips to show
 * twenty names.
 */
export async function namesFor(addresses: string[]): Promise<Record<string, string>> {
	const unique = [...new Set(addresses.filter(Boolean))]
	if (unique.length === 0) return {}
	const rows = await sql<{ public_key: string; handle: string }>(
		`select c.public_key, h.handle
		 from chain_accounts c
		 join handles h on h.account_id = c.account_id and h.released_at is null
		 where c.public_key = any($1::text[])`,
		[unique],
	)
	return Object.fromEntries(rows.map((row) => [row.public_key, row.handle]))
}

/** The chain account behind an address, when Rinde holds its key. */
export async function accountAt(address: string, network: Network) {
	const row = await one<{ account_id: string }>(
		"select account_id from chain_accounts where public_key = $1 and network = $2",
		[address, network],
	)
	if (!row) return null
	return findChainAccount(row.account_id, "stellar", network)
}
