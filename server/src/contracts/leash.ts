import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { fromStroops, invoke, read, toStroops, type Arg } from "../soroban.js"
import { contractId, requireKnownToken, tokenId } from "./ids.js"

/**
 * A leash: somebody else may spend up to a cap, until a date, and you can
 * cut it at any moment.
 *
 * Two things about this are worth knowing before reading the routes.
 *
 * The cap is set as the token's own allowance as well as being checked by
 * the contract, so a bug in the contract cannot spend past it. The money
 * never leaves the owner's account until a spend actually happens, which is
 * why opening a leash does not need the fund redeeming first.
 *
 * Only the spender can spend. `spend` calls `spender.require_auth()`, so
 * Rinde cannot pull from a leash on the spender's behalf unless that
 * spender is itself a Rinde account whose key the custodian holds. That is
 * the honest shape of a delegated allowance and the screens say so.
 */

export type Leash = {
	id: number
	owner: string
	spender: string
	token: string
	cap: string
	spent: string
	left: string
	expiresAt: number
	label: string
	revoked: boolean
	/** True when the clock has run out, whatever the revoked flag says. */
	expired: boolean
}

export type RawLeash = {
	owner: string
	spender: string
	token: string
	cap: bigint
	spent: bigint
	expires_at: bigint | number
	label: string
	revoked: boolean
}

export const LEASH_REFUSALS: Record<number, string> = {
	1: "That leash does not exist.",
	2: "Set a cap above zero.",
	3: "Pick a date in the future.",
	4: "That leash was already cut.",
	5: "That leash has run out.",
	6: "That is more than the leash allows.",
	7: "Enter an amount above zero.",
	8: "You cannot put yourself on your own leash.",
}

/** Exported so a test can pin the derived fields without a ledger. */
export function shape(id: number, raw: RawLeash, now: number): Leash {
	const cap = raw.cap
	const spent = raw.spent
	const expiresAt = Number(raw.expires_at)
	return {
		id,
		owner: raw.owner,
		spender: raw.spender,
		token: raw.token,
		cap: fromStroops(cap),
		spent: fromStroops(spent),
		left: fromStroops(cap - spent),
		expiresAt,
		label: raw.label,
		revoked: raw.revoked,
		expired: expiresAt <= now,
	}
}

export async function getLeash(
	network: Network,
	id: number,
	now = Math.floor(Date.now() / 1000),
): Promise<Leash> {
	const raw = await read<RawLeash>(network, contractId("leash", network), "get", [{ u32: id }])
	return shape(id, raw, now)
}

/** Every leash this address opened, newest first. */
export async function leashesOf(
	network: Network,
	owner: string,
	now = Math.floor(Date.now() / 1000),
): Promise<Leash[]> {
	const ids = await read<number[]>(network, contractId("leash", network), "of", [
		{ address: owner },
	])
	const leashes = await Promise.all(ids.map((id) => getLeash(network, Number(id), now)))
	return leashes.sort((a, b) => b.id - a.id)
}

export async function createLeash(
	account: ChainAccount,
	input: { spender: string; cap: string; expiresAt: number; label: string },
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	const args: Arg[] = [
		{ address: account.publicKey },
		{ address: input.spender },
		{ address: tokenId(account.network) },
		{ i128: toStroops(input.cap) },
		{ u64: BigInt(input.expiresAt) },
		{ string: input.label },
	]
	return invoke(account, contractId("leash", account.network), "create", args, {
		action: "leash.create",
		...note,
	})
}

export async function revokeLeash(
	account: ChainAccount,
	id: number,
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	return invoke(
		account,
		contractId("leash", account.network),
		"revoke",
		[{ u32: id }],
		{ action: "leash.revoke", ...note },
	)
}

/**
 * Spending against a leash somebody opened for you.
 *
 * Only reachable when the spender is a Rinde account, because the contract
 * wants the spender's signature and the custodian only holds Rinde's keys.
 */
export async function spendLeash(
	spender: ChainAccount,
	input: { id: number; to: string; amount: string },
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	requireKnownToken((await getLeash(spender.network, input.id)).token, spender.network)
	return invoke(
		spender,
		contractId("leash", spender.network),
		"spend",
		[{ u32: input.id }, { address: input.to }, { i128: toStroops(input.amount) }],
		{ action: "leash.spend", ...note },
	)
}
