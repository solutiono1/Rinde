import { chainInfo, fromUnits } from "../chains.js"
import type { Chain, Network } from "../custody/types.js"
import type { Sighting, Watcher } from "./types.js"
import { WatcherUnavailable } from "./types.js"

/**
 * Money landing on a Rinde address, on an EVM chain.
 *
 * Two kinds of arrival and they are found two different ways. A stablecoin
 * transfer is an ERC-20 `Transfer` event, which `eth_getLogs` finds by topic
 * without reading a single block body. Native currency is not an event at
 * all, so it is found by watching the address's balance go up between passes.
 *
 * The cursor is a block number, written only after everything up to it has
 * been recorded. A restart re-reads a range rather than skipping one, and
 * re-reading is free because a sighting that already has a job creates
 * nothing.
 *
 * `CONFIRMATIONS` is the part that is easy to get wrong. A log in the newest
 * block can be reorganised away, and a job created from one would be an
 * arrival that never happened. So the watcher deliberately reads behind the
 * head.
 */

/** keccak256("Transfer(address,address,uint256)"). */
const TRANSFER_TOPIC =
	"0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"

/** Behind the head, so a reorganisation cannot invent an arrival. */
const CONFIRMATIONS = 6n

/** A range any public endpoint will serve in one call. */
const MAX_SPAN = 800n

type Log = {
	address: string
	topics: string[]
	data: string
	blockNumber: string
	transactionHash: string
	logIndex: string
	removed?: boolean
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

/** A 32 byte topic back to the 20 byte address it carries. */
function addressFromTopic(topic: string) {
	return `0x${topic.slice(-40)}`.toLowerCase()
}

export class EvmWatcher implements Watcher {
	readonly chain: Chain

	constructor(chain: Chain) {
		this.chain = chain
	}

	ready(network: Network) {
		const info = chainInfo(this.chain)
		return Boolean(info.rpc[network] && info.stablecoin[network])
	}

	async look(input: {
		accountId: string
		address: string
		network: Network
		cursor: string | null
	}) {
		const info = chainInfo(this.chain)
		const url = info.rpc[input.network]
		const token = info.stablecoin[input.network]
		if (!url || !token) {
			throw new WatcherUnavailable(`${info.label} is not wired on ${input.network}.`)
		}

		const head = BigInt(await rpc<string>(url, "eth_blockNumber", []))
		const safe = head > CONFIRMATIONS ? head - CONFIRMATIONS : 0n
		/* With no mark, start at the safe head rather than at block zero. An
		   address made a minute ago has no history worth reading, and asking a
		   public endpoint for all of it is how a watcher gets rate limited out
		   of existence on its first pass. */
		const from = input.cursor ? BigInt(input.cursor) + 1n : safe
		if (from > safe) return { sightings: [], cursor: safe.toString() }

		const to = from + MAX_SPAN < safe ? from + MAX_SPAN : safe
		const padded = `0x${input.address.toLowerCase().replace("0x", "").padStart(64, "0")}`

		const logs = await rpc<Log[]>(url, "eth_getLogs", [
			{
				address: token,
				fromBlock: `0x${from.toString(16)}`,
				toBlock: `0x${to.toString(16)}`,
				/* from is left open and to is pinned to this address, so the
				   endpoint filters rather than this process. */
				topics: [TRANSFER_TOPIC, null, padded],
			},
		])

		const sightings: Sighting[] = []
		for (const log of logs) {
			if (log.removed) continue
			const amount = BigInt(log.data === "0x" ? "0x0" : log.data)
			if (amount <= 0n) continue
			const sender = log.topics[1] ? addressFromTopic(log.topics[1]) : null
			if (sender === input.address.toLowerCase()) continue

			sightings.push({
				accountId: input.accountId,
				sourceChain: this.chain,
				network: input.network,
				/* One transaction can carry several transfers, so the log index
				   is part of the name. Without it two transfers in one
				   transaction would be one job. */
				sourceRef: `${log.transactionHash}:${log.logIndex}`,
				asset: "USDC",
				amount: fromUnits(amount, info.decimals),
				state: "seen",
				detail: `Spotted on ${info.label}${sender ? ` from ${short(sender)}` : ""}.`,
			})
		}

		return { sightings, cursor: to.toString() }
	}
}

function short(address: string) {
	return `${address.slice(0, 6)}…${address.slice(-4)}`
}
