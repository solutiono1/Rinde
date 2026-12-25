import { STABLE, type AssetCode } from "./assets.js"
import type { ChainAccount } from "./chain-accounts.js"
import { BLEND_POOL } from "./fund/blend.js"
import { CONTRACTS } from "./contracts/ids.js"
import { namesFor } from "./contracts/people.js"
import { FUND_CONTRACT } from "./fund/demo.js"
import { HORIZON } from "./stellar.js"

/**
 * Money in and money out, from the ledger's own record.
 *
 * Horizon lists every operation that moved a balance, contract calls included,
 * so this is the whole history and not only what this app remembers doing.
 */

export type ActivityEntry = {
	id: string
	/** Which way it went, from this person's side. */
	direction: "in" | "out"
	kind: "payment" | "fund" | "loan" | "leash" | "pledge" | "split" | "contract"
	asset: AssetCode
	amount: string
	/** The other side's address, and their handle when they have one here. */
	party: string | null
	partyName: string | null
	hash: string
	at: string
}

type Change = {
	asset_type: string
	asset_code?: string
	asset_issuer?: string
	type: string
	from?: string
	to?: string
	amount: string
}

type Operation = {
	id: string
	type: string
	transaction_successful: boolean
	transaction_hash: string
	created_at: string
	from?: string
	to?: string
	amount?: string
	asset_type?: string
	asset_code?: string
	asset_issuer?: string
	funder?: string
	account?: string
	starting_balance?: string
	asset_balance_changes?: Change[]
}

/** One of the two assets Rinde knows, or null for anything else. */
function assetOf(
	entry: { asset_type?: string; asset_code?: string; asset_issuer?: string },
	network: ChainAccount["network"],
): AssetCode | null {
	if (entry.asset_type === "native") return "XLM"
	const stable = STABLE[network]
	/* The issuer and not only the code: anybody can issue something they call
	   USDC, and it is not money because it says so. */
	return stable && entry.asset_code === stable.code && entry.asset_issuer === stable.issuer
		? "USDC"
		: null
}

/** Exported so a test can feed it Horizon's own shapes. */
export function toEntries(
	operations: Operation[],
	account: Pick<ChainAccount, "publicKey" | "network">,
	known: Record<string, ActivityEntry["kind"]>,
): Omit<ActivityEntry, "partyName">[] {
	const me = account.publicKey
	const entries: Omit<ActivityEntry, "partyName">[] = []

	for (const op of operations) {
		if (!op.transaction_successful) continue
		const moves =
			op.type === "create_account"
				? [
						{
							asset_type: "native",
							from: op.funder,
							to: op.account,
							amount: op.starting_balance ?? "0",
						},
					]
				: op.type === "invoke_host_function"
					? (op.asset_balance_changes ?? [])
					: op.type === "payment"
						? [{ ...op, amount: op.amount ?? "0" }]
						: []

		moves.forEach((move, index) => {
			const asset = assetOf(move, account.network)
			if (!asset || (move.from !== me && move.to !== me) || move.from === move.to) return
			const party = (move.from === me ? move.to : move.from) ?? null
			const contract = party ? known[party] : undefined
			entries.push({
				id: `${op.id}-${index}`,
				direction: move.from === me ? "out" : "in",
				/* The pool moves two assets for two reasons. The balance is held
				   in XLM and the loan is drawn in USDC, so which one moved says
				   which of the two this was. */
				kind:
					contract === "fund" && asset === "USDC"
						? "loan"
						: (contract ?? (party?.startsWith("C") ? "contract" : "payment")),
				asset,
				amount: move.amount,
				party,
				hash: op.transaction_hash,
				at: op.created_at,
			})
		})
	}
	return entries
}

function knownContracts(network: ChainAccount["network"]) {
	const known: Record<string, ActivityEntry["kind"]> = {}
	const add = (id: string | null | undefined, kind: ActivityEntry["kind"]) => {
		if (id) known[id] = kind
	}
	add(BLEND_POOL[network], "fund")
	add(FUND_CONTRACT[network], "fund")
	add(CONTRACTS.leash[network], "leash")
	add(CONTRACTS.pledge[network], "pledge")
	add(CONTRACTS.split[network], "split")
	return known
}

export async function recentPayments(account: ChainAccount, limit = 30): Promise<ActivityEntry[]> {
	const response = await fetch(
		`${HORIZON[account.network]}/accounts/${account.publicKey}/payments?order=desc&limit=${limit}`,
		{ signal: AbortSignal.timeout(15_000) },
	)
	/* Not on the ledger yet, so nothing has happened to it. */
	if (response.status === 404) return []
	if (!response.ok) throw new Error(`Horizon answered ${response.status}.`)
	const body = (await response.json()) as { _embedded: { records: Operation[] } }
	const entries = toEntries(body._embedded.records, account, knownContracts(account.network))

	const names = await namesFor(entries.map((entry) => entry.party ?? ""))
	return entries.map((entry) => ({
		...entry,
		partyName: entry.party ? (names[entry.party] ?? null) : null,
	}))
}
