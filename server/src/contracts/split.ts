import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { fromStroops, invoke, read, toStroops, type Arg } from "../soroban.js"
import { contractId, isKnownToken, requireKnownToken, tokenId } from "./ids.js"

/**
 * A split: a tab written down, settled one person at a time.
 *
 * The contract never holds anything. A settle moves money straight from the
 * person who owes to the person who paid, so there is no half-collected
 * state with money stuck in the middle and nobody has to trust Rinde to be
 * holding it.
 *
 * A settle is signed by the member who owes, not by whoever wrote the tab,
 * which is why the screen shows a split you created and a split you are on
 * as two different things with two different buttons.
 */

export type Share = {
	member: string
	amount: string
	settled: boolean
}

export type Split = {
	id: number
	creator: string
	token: string
	description: string
	total: string
	outstanding: string
	createdAt: number
	shares: Share[]
}

type RawSplit = {
	creator: string
	token: string
	description: string
	total: bigint
	created_at: bigint | number
}

type RawShare = { member: string; amount: bigint; settled: boolean }

export const SPLIT_REFUSALS: Record<number, string> = {
	1: "That split does not exist.",
	2: "Add at least one person.",
	3: "Every share has to be above zero.",
	4: "Somebody is on that list twice.",
	5: "You cannot owe yourself.",
	6: "You are not on that split.",
	7: "That share is already paid.",
	8: "That is too many people for one split.",
}

/** Matching `MAX_MEMBERS` in the contract. */
export const MAX_SPLIT_MEMBERS = 20

/**
 * How much of a tab's description we will show, and how many tabs a person
 * can be shown as named on.
 *
 * The contract is open to anybody, which is the point: a tab is useful only
 * if the person who paid can write one without asking us. It also means a
 * stranger can name you on a tab they invented, with whatever words they
 * like, and have it appear in your app. They cannot take a penny that way,
 * and nothing here pretends otherwise, but they could fill the screen, and
 * a wall of somebody else's text in your money app is its own kind of harm.
 *
 * So the words are cut and the list is capped. Tabs you wrote yourself are
 * not capped: nobody is flooding themselves.
 */
export const MAX_DESCRIPTION = 140
export const MAX_OWED_SHOWN = 50

/** A tab's words, cut to something that fits a line on a phone. */
export function shortDescription(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim()
	return flat.length <= MAX_DESCRIPTION ? flat : `${flat.slice(0, MAX_DESCRIPTION - 1).trimEnd()}\u2026`
}

/** The newest tabs, and no more of them than a person can read. */
export function newestFirst<T extends { createdAt: number }>(tabs: T[]): T[] {
	return [...tabs].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_OWED_SHOWN)
}

export async function getSplit(network: Network, id: number): Promise<Split> {
	const contract = contractId("split", network)
	const [raw, rawShares, outstanding] = await Promise.all([
		read<RawSplit>(network, contract, "get", [{ u32: id }]),
		read<RawShare[]>(network, contract, "shares", [{ u32: id }]),
		read<bigint>(network, contract, "outstanding", [{ u32: id }]),
	])
	return {
		id,
		creator: raw.creator,
		token: raw.token,
		description: shortDescription(raw.description),
		total: fromStroops(raw.total),
		outstanding: fromStroops(outstanding),
		createdAt: Number(raw.created_at),
		shares: rawShares.map((share) => ({
			member: share.member,
			amount: fromStroops(share.amount),
			settled: share.settled,
		})),
	}
}

async function splitsFrom(network: Network, method: string, who: string): Promise<Split[]> {
	const ids = await read<number[]>(network, contractId("split", network), method, [
		{ address: who },
	])
	const splits = await Promise.all(ids.map((id) => getSplit(network, Number(id))))
	/* Anybody can put anybody on a tab, in any token. One Rinde would refuse
	   to pay is not shown as a debt. */
	return splits
		.filter((split) => isKnownToken(split.token, network))
		.sort((a, b) => b.id - a.id)
}

/** Tabs this address wrote down and is owed on. */
export async function splitsCreatedBy(network: Network, who: string) {
	return splitsFrom(network, "created_by", who)
}

/** Tabs this address is named on and owes. */
export async function splitsOwedBy(network: Network, who: string) {
	return splitsFrom(network, "owed_by", who)
}

export async function createSplit(
	account: ChainAccount,
	input: { description: string; owed: { member: string; amount: string }[] },
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	const args: Arg[] = [
		{ address: account.publicKey },
		{ address: tokenId(account.network) },
		{ string: input.description },
		{
			vec: input.owed.map((entry) => ({
				struct: {
					member: { address: entry.member },
					amount: { i128: toStroops(entry.amount) },
				},
			})),
		},
	]
	return invoke(account, contractId("split", account.network), "create", args, {
		action: "split.create",
		...note,
	})
}

/**
 * Paying your share.
 *
 * Signed by the member, and the money goes straight to the creator. The
 * member address is passed as well as signing, because the contract looks
 * the share up by it rather than by whoever sent the transaction.
 */
export async function settleSplit(
	member: ChainAccount,
	id: number,
	note: { ip?: string | null; userAgent?: string | null },
): Promise<string> {
	requireKnownToken((await getSplit(member.network, id)).token, member.network)
	return invoke(
		member,
		contractId("split", member.network),
		"settle",
		[{ u32: id }, { address: member.publicKey }],
		{ action: "split.settle", ...note },
	)
}
