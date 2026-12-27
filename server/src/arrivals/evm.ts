import { chainInfo } from "../chains.js"
import { custodianFor } from "../custody/index.js"
import type { Chain, EvmSignRequest, Network } from "../custody/types.js"

/**
 * Talking to an EVM chain, including the part where we sign.
 *
 * The watchers only ever read. This is what the bridge leg needs on top: a
 * nonce, a gas estimate, a fee that will actually be accepted, a signature
 * from the custodian, and a receipt read back before anything is called done.
 *
 * Nothing here knows what CCTP is. It builds and sends a transaction from an
 * address Rinde holds the key to, which is the one capability `bridge.ts`
 * was missing and the reason every job used to stop at `seen`.
 */

export class EvmUnreachable extends Error {}
/** The chain ran the call and rejected it. A retry will fail the same way. */
export class EvmReverted extends Error {}

export async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
	let response: Response
	try {
		response = await fetch(url, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
			signal: AbortSignal.timeout(25_000),
		})
	} catch (error) {
		throw new EvmUnreachable(String(error))
	}
	if (!response.ok) throw new EvmUnreachable(`${method} answered ${response.status}`)

	const body = (await response.json()) as {
		result?: T
		error?: { message?: string; code?: number }
	}
	if (body.error) {
		const message = body.error.message ?? "the call was rejected"
		/* A revert is the contract's answer, not the network's. Code 3 is the
		   JSON-RPC convention for it, and the text says so when the code does
		   not. Telling the two apart is what stops the router retrying a
		   transaction that can only ever be rejected. */
		if (body.error.code === 3 || /revert|insufficient|exceeds/i.test(message)) {
			throw new EvmReverted(message)
		}
		throw new EvmUnreachable(message)
	}
	if (body.result === undefined) throw new EvmUnreachable(`${method} returned nothing`)
	return body.result
}

/** A read. Returns the raw 0x word, for the caller to decode. */
export async function ethCall(url: string, to: string, data: string) {
	return rpc<string>(url, "eth_call", [{ to, data }, "latest"])
}

export async function nativeBalance(url: string, address: string) {
	return BigInt(await rpc<string>(url, "eth_getBalance", [address, "latest"]))
}

export async function chainIdOf(url: string) {
	/* Read rather than stored. A chain id that disagrees with the endpoint is
	   a transaction signed for the wrong chain, and there is no reason to hold
	   a constant the endpoint will tell us for free. */
	return Number(BigInt(await rpc<string>(url, "eth_chainId", [])))
}

/**
 * What the next transaction from this address should cost.
 *
 * `baseFeePerGas` moves with demand and can double between blocks, so the cap
 * is twice the current base plus the tip. Under EIP-1559 the surplus is not
 * spent: a transaction pays the base fee of the block it lands in and the tip,
 * and the cap only decides whether it is allowed to land at all. Setting it
 * tight is how a transaction sits in the pool for an hour.
 */
async function fees(url: string) {
	const block = await rpc<{ baseFeePerGas?: string }>(url, "eth_getBlockByNumber", [
		"latest",
		false,
	])
	const base = BigInt(block.baseFeePerGas ?? "0x0")

	let tip = 1_000_000n
	try {
		tip = BigInt(await rpc<string>(url, "eth_maxPriorityFeePerGas", []))
	} catch {
		/* Not every endpoint serves this. A gwei is a fair tip on every chain
		   Rinde watches and the cap below still covers it. */
	}
	/* Some testnet endpoints answer zero, which gets a transaction accepted
	   and then never mined. */
	if (tip === 0n) tip = 1_000_000n

	return { maxPriorityFeePerGas: tip, maxFeePerGas: base * 2n + tip }
}

export type EvmSend = {
	/* The chain is on the send rather than only its endpoint, so every error
	   message can name the chain and nothing has to work backwards from a URL
	   to say which chain refused. */
	chain: Chain
	network: Network
	keyRef: string
	/** The custodian that holds this key, so the right one is asked. */
	custodian: string
	address: string
	to: string
	data: `0x${string}`
	value?: bigint
	/** Used when the chain will not estimate, which it will not for a call
	 *  whose state is not in place yet. */
	gasFallback?: bigint
}

export function endpointFor(chain: Chain, network: Network) {
	const url = chainInfo(chain).rpc[network]
	if (!url) {
		throw new EvmUnreachable(`${chainInfo(chain).label} has no endpoint on ${network}.`)
	}
	return url
}

export type EvmPlan = {
	chainId: number
	nonce: number
	gas: bigint
	maxFeePerGas: bigint
	maxPriorityFeePerGas: bigint
	/** What this transaction can cost at the cap, in wei. */
	budget: bigint
}

/**
 * Works out what a transaction needs, without sending it.
 *
 * Split from sending so the gas check can happen first. The door has to be
 * funded before the burn, and funding it needs to know the number, so the
 * number has to be available before anything is signed.
 */
export async function planTransaction(send: EvmSend): Promise<EvmPlan> {
	const url = endpointFor(send.chain, send.network)
	const [chainId, nonceHex, fee] = await Promise.all([
		chainIdOf(url),
		rpc<string>(url, "eth_getTransactionCount", [send.address, "pending"]),
		fees(url),
	])

	let gas: bigint
	try {
		const estimate = await rpc<string>(url, "eth_estimateGas", [
			{
				from: send.address,
				to: send.to,
				data: send.data,
				value: `0x${(send.value ?? 0n).toString(16)}`,
			},
		])
		/* A fifth on top. An estimate is of this block's state and the
		   transaction lands on a later one, and a CCTP burn writes storage
		   whose cost depends on what is already there. */
		gas = (BigInt(estimate) * 12n) / 10n
	} catch (error) {
		if (!send.gasFallback) throw error
		gas = send.gasFallback
	}

	return {
		chainId,
		nonce: Number(BigInt(nonceHex)),
		gas,
		maxFeePerGas: fee.maxFeePerGas,
		maxPriorityFeePerGas: fee.maxPriorityFeePerGas,
		budget: gas * fee.maxFeePerGas + (send.value ?? 0n),
	}
}

/**
 * Signs a planned transaction and puts it on the chain.
 *
 * Returns the hash as soon as the chain accepts it, not when it is mined.
 * Waiting is `receiptFor`, separately, because a job that has broadcast and
 * crashed before the receipt must resume by reading the chain rather than by
 * sending a second transaction.
 */
export async function sendTransaction(send: EvmSend, plan: EvmPlan) {
	const request: EvmSignRequest = {
		keyRef: send.keyRef,
		address: send.address,
		chainId: plan.chainId,
		nonce: plan.nonce,
		to: send.to,
		data: send.data,
		value: send.value ?? 0n,
		gas: plan.gas,
		maxFeePerGas: plan.maxFeePerGas,
		maxPriorityFeePerGas: plan.maxPriorityFeePerGas,
	}
	const raw = await custodianFor(send.custodian).signEvm(request)
	return rpc<string>(
		endpointFor(send.chain, send.network),
		"eth_sendRawTransaction",
		[raw],
	)
}

export type Receipt = { hash: string; ok: boolean; blockNumber: bigint }

/**
 * Waits for a transaction to be mined, and says whether it worked.
 *
 * `status` is the thing that matters and the thing that is easy to skip. A
 * transaction can be mined and still have reverted, which spends the gas and
 * does nothing, and treating that as success would mean a job that moves to
 * `attesting` over a burn that never happened.
 */
export async function receiptFor(
	url: string,
	hash: string,
	attempts = 40,
	gapMs = 3_000,
): Promise<Receipt | null> {
	for (let i = 0; i < attempts; i++) {
		const found = await rpc<{ status?: string; blockNumber?: string } | null>(
			url,
			"eth_getTransactionReceipt",
			[hash],
		).catch(() => null)
		if (found?.blockNumber) {
			return {
				hash,
				ok: BigInt(found.status ?? "0x0") === 1n,
				blockNumber: BigInt(found.blockNumber),
			}
		}
		await new Promise((resume) => setTimeout(resume, gapMs))
	}
	return null
}
