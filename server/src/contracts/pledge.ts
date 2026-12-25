import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { fromStroops, invoke, read, toStroops, type Arg } from "../soroban.js"
import { contractId, requireKnownToken, tokenId } from "./ids.js"

/**
 * A pledge: money locked against a promise, with somebody else holding the
 * casting vote.
 *
 * The contract holds the money, which is the part that makes it mean
 * anything. It refuses to resolve before the deadline, not even for the
 * owner, and after the deadline plus three days anybody at all can finish
 * it. That last part is deliberate: a pledge whose outcome needed Rinde to
 * run a cron job would stop working the day Rinde stops running cron jobs.
 */

export const PLEDGE_STATUS = ["pending", "kept", "broken", "slashed"] as const
export type PledgeStatus = (typeof PLEDGE_STATUS)[number]

export const PLEDGE_STAGE: Record<PledgeStatus, string> = {
	pending: "Open",
	kept: "Kept",
	broken: "Broken",
	slashed: "Timed out",
}

export type Pledge = {
	id: number
	owner: string
	token: string
	amount: string
	goal: string
	witness: string
	forfeitTo: string
	deadline: number
	status: PledgeStatus
	/** False until the deadline passes. The witness cannot speak before it. */
	resolvable: boolean
	/** When anybody may finish it, deadline plus the grace period. */
	openToKeepersAt: number
}

export type RawPledge = {
	owner: string
	token: string
	amount: bigint
	goal: string
	witness: string
	forfeit_to: string
	deadline: bigint | number
	status: unknown
}

export const PLEDGE_REFUSALS: Record<number, string> = {
	1: "That pledge does not exist.",
	2: "Enter an amount above zero.",
	3: "Pick a deadline in the future.",
	4: "Pick somebody else to witness it.",
	5: "The forfeit cannot come back to you.",
	6: "That pledge is already settled.",
	7: "It is too early. Wait for the deadline.",
	8: "It is still the witness's call.",
}

/** Three days, matching `GRACE` in the contract. */
export const KEEPER_GRACE_SECONDS = 3 * 24 * 60 * 60

/**
 * A contract enum comes back as a name, a tagged object or a number
 * depending on how it was declared and what read it. All three are handled
 * here rather than in four call sites that each guess differently.
 */
export function statusOf(raw: unknown): PledgeStatus {
	if (typeof raw === "number") return PLEDGE_STATUS[raw] ?? "pending"
	if (typeof raw === "string") {
		const lower = raw.toLowerCase()
		return (PLEDGE_STATUS as readonly string[]).includes(lower)
			? (lower as PledgeStatus)
			: "pending"
	}
	if (raw && typeof raw === "object") {
		const tag = (raw as { tag?: string }).tag ?? Object.keys(raw)[0]
		if (tag) return statusOf(tag)
	}
	return "pending"
}

/** Exported so a test can pin the derived fields without a ledger. */
export function shape(id: number, raw: RawPledge, now: number): Pledge {
	const deadline = Number(raw.deadline)
	return {
		id,
		owner: raw.owner,
		token: raw.token,
		amount: fromStroops(raw.amount),
		goal: raw.goal,
		witness: raw.witness,
		forfeitTo: raw.forfeit_to,
		deadline,
		status: statusOf(raw.status),
		resolvable: now >= deadline,
		openToKeepersAt: deadline + KEEPER_GRACE_SECONDS,
	}
}

export async function getPledge(
	network: Network,
	id: number,
	now = Math.floor(Date.now() / 1000),
): Promise<Pledge> {
	const raw = await read<RawPledge>(network, contractId("pledge", network), "get", [
		{ u32: id },
	])
	return shape(id, raw, now)
}

export async function pledgesOf(
	network: Network,
	owner: string,
	now = Math.floor(Date.now() / 1000),
): Promise<Pledge[]> {
	const ids = await read<number[]>(network, contractId("pledge", network), "of", [
		{ address: owner },
	])
	const pledges = await Promise.all(ids.map((id) => getPledge(network, Number(id), now)))
	return pledges.sort((a, b) => b.id - a.id)
}

export async function createPledge(
	account: ChainAccount,
	input: {
		amount: string
		goal: string
		witness: string
		forfeitTo: string
		deadline: number
	},
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	const args: Arg[] = [
		{ address: account.publicKey },
		{ address: tokenId(account.network) },
		{ i128: toStroops(input.amount) },
		{ string: input.goal },
		{ address: input.witness },
		{ address: input.forfeitTo },
		{ u64: BigInt(input.deadline) },
	]
	return invoke(account, contractId("pledge", account.network), "create", args, {
		action: "pledge.create",
		...note,
	})
}

/**
 * The witness speaking.
 *
 * Signed by the witness, not the owner, which is the whole point: a promise
 * you can mark kept yourself is not a promise.
 */
export async function resolvePledge(
	witness: ChainAccount,
	id: number,
	kept: boolean,
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	requireKnownToken((await getPledge(witness.network, id)).token, witness.network)
	return invoke(
		witness,
		contractId("pledge", witness.network),
		"resolve",
		[{ u32: id }, { bool: kept }],
		{ action: "pledge.resolve", ...note },
	)
}
