import { chainInfo, fromUnits } from "../chains.js"
import type { Network } from "../custody/types.js"
import type { Sighting, Watcher } from "./types.js"
import { WatcherUnavailable } from "./types.js"

/**
 * Money landing on a Rinde address, on Solana.
 *
 * Solana has no log filter to ask, so the shape is different: list the
 * signatures that touched the address since the last one, then ask each
 * transaction what it did to the token balances. The RPC hands back the token
 * balances before and after, so the amount is the difference rather than
 * something parsed out of instruction data.
 *
 * The cursor is a signature, which is what `getSignaturesForAddress` takes as
 * `until`. It is written last, so a crash re-reads rather than skips.
 *
 * Only finalized transactions are read. A processed one can still be dropped,
 * and a job created from a dropped transaction is an arrival that never
 * happened.
 */

const PAGE = 25

type SignatureRow = { signature: string; err: unknown; blockTime?: number | null }

type TokenBalance = {
	accountIndex: number
	mint: string
	owner?: string
	uiTokenAmount: { amount: string; decimals: number }
}

type Parsed = {
	meta?: {
		err: unknown
		preTokenBalances?: TokenBalance[]
		postTokenBalances?: TokenBalance[]
	} | null
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
	let response: Response
	try {
		response = await fetch(url, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
			signal: AbortSignal.timeout(20_000),
		})
	} catch (error) {
		throw new WatcherUnavailable(String(error))
	}
	if (!response.ok) throw new WatcherUnavailable(`${method} answered ${response.status}`)
	const body = (await response.json()) as { result?: T; error?: { message?: string } }
	if (body.error) throw new WatcherUnavailable(body.error.message ?? "RPC refused")
	if (body.result === undefined) throw new WatcherUnavailable(`${method} returned nothing`)
	return body.result
}

export class SolanaWatcher implements Watcher {
	readonly chain = "solana" as const

	ready(network: Network) {
		const info = chainInfo("solana")
		return Boolean(info.rpc[network] && info.stablecoin[network])
	}

	async look(input: {
		accountId: string
		address: string
		network: Network
		cursor: string | null
	}) {
		const info = chainInfo("solana")
		const url = info.rpc[input.network]
		const mint = info.stablecoin[input.network]
		if (!url || !mint) {
			throw new WatcherUnavailable(`Solana is not wired on ${input.network}.`)
		}

		const rows = await rpc<SignatureRow[]>(url, "getSignaturesForAddress", [
			input.address,
			{
				limit: PAGE,
				...(input.cursor ? { until: input.cursor } : {}),
				commitment: "finalized",
			},
		])

		/* Newest first from the RPC. Read oldest first so the cursor only ever
		   moves forward, even if the batch is cut short by an error. */
		const ordered = [...rows].reverse().filter((row) => !row.err)
		const sightings: Sighting[] = []
		let cursor = input.cursor

		for (const row of ordered) {
			const credited = await this.credited(url, row.signature, input.address, mint)
			cursor = row.signature
			if (credited === null || credited <= 0n) continue
			sightings.push({
				accountId: input.accountId,
				sourceChain: "solana",
				network: input.network,
				/* One signature is one transaction, and the amount here is the
				   whole of what that transaction did to this address, so the
				   signature on its own names it. */
				sourceRef: row.signature,
				asset: "USDC",
				amount: fromUnits(credited, info.decimals),
				state: "seen",
				detail: "Spotted on Solana.",
			})
		}

		return { sightings, cursor }
	}

	/**
	 * What one transaction added to this address's balance of this mint.
	 *
	 * Taken as the difference between the balances the RPC reports before and
	 * after, rather than from the instructions. A transfer can be wrapped in
	 * anything; the balance change is the balance change.
	 */
	private async credited(url: string, signature: string, owner: string, mint: string) {
		const parsed = await rpc<Parsed | null>(url, "getTransaction", [
			signature,
			{ encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" },
		])
		const meta = parsed?.meta
		if (!meta || meta.err) return null

		const sum = (balances: TokenBalance[] | undefined) =>
			(balances ?? [])
				.filter((entry) => entry.mint === mint && entry.owner === owner)
				.reduce((total, entry) => total + BigInt(entry.uiTokenAmount.amount), 0n)

		return sum(meta.postTokenBalances) - sum(meta.preTokenBalances)
	}
}
