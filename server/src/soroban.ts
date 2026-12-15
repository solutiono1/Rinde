import {
	Account,
	Address,
	BASE_FEE,
	Contract,
	TransactionBuilder,
	nativeToScVal,
	scValToNative,
	xdr,
} from "@stellar/stellar-sdk"
import { NULL_ACCOUNT } from "@stellar/stellar-sdk/contract"
import { Api, Server } from "@stellar/stellar-sdk/rpc"
import type { ChainAccount } from "./chain-accounts.js"
import { logSigning } from "./chain-accounts.js"
import { custodian } from "./custody/index.js"
import { NETWORK_PASSPHRASE } from "./custody/local.js"
import type { Network } from "./custody/types.js"

/**
 * Calling a Soroban contract from the server.
 *
 * Two things happen here and they are not the same shape.
 *
 * A read costs nothing and proves nothing: build a transaction nobody will
 * ever submit, on an account that does not exist, simulate it, and keep the
 * return value. No key, no fee, no ledger write. Every balance and rate on
 * screen comes through `read`.
 *
 * A write goes through the custodian, which means it has already been through
 * the PIN gate, because the custodian is the only thing that can sign and
 * `grants.ts` is the only thing that opens it. `invoke` does not know about
 * PINs and does not need to: it cannot produce a signature on its own.
 */

export const RPC_URL: Record<Network, string> = {
	testnet: "https://soroban-testnet.stellar.org",
	mainnet: "https://mainnet.sorobanrpc.com",
}

export class SorobanUnreachable extends Error {}
export class ContractRefused extends Error {
	constructor(
		message: string,
		/** The contract's own error number, when it gave one. */
		readonly code: number | null,
	) {
		super(message)
	}
}

/** Stellar carries seven decimal places. Everything inside is stroops. */
export const STROOPS = 10_000_000n

export function toStroops(amount: string | number): bigint {
	const fixed = Number(amount).toFixed(7)
	const [whole = "0", fraction = ""] = fixed.split(".")
	const sign = whole.startsWith("-") ? -1n : 1n
	const units = BigInt(whole.replace("-", "")) * STROOPS
	return sign * (units + BigInt(fraction.padEnd(7, "0")))
}

export function fromStroops(stroops: bigint | string | number): string {
	const value = BigInt(stroops)
	const sign = value < 0n ? "-" : ""
	const abs = value < 0n ? -value : value
	const whole = abs / STROOPS
	const fraction = (abs % STROOPS).toString().padStart(7, "0")
	return `${sign}${whole}.${fraction}`
}

export type Arg = { address: string } | { i128: bigint } | { u32: number }

function toScVal(arg: Arg): xdr.ScVal {
	if ("address" in arg) return new Address(arg.address).toScVal()
	if ("i128" in arg) return nativeToScVal(arg.i128, { type: "i128" })
	return nativeToScVal(arg.u32, { type: "u32" })
}

/** The contract error number out of a simulation that came back as a failure. */
function refusalCode(text: string): number | null {
	const match = /Error\(Contract, #(\d+)\)/.exec(text)
	return match ? Number(match[1]) : null
}

/**
 * Reads a contract, without a key and without touching the ledger.
 *
 * Nothing is submitted. If the simulation says the call would fail, that is a
 * refusal from the contract, not a network problem, and it is reported as one.
 */
export async function read<T>(
	network: Network,
	contractId: string,
	method: string,
	args: Arg[] = [],
): Promise<T> {
	const server = new Server(RPC_URL[network])
	const source = new Account(NULL_ACCOUNT, "0")
	const tx = new TransactionBuilder(source, {
		fee: BASE_FEE,
		networkPassphrase: NETWORK_PASSPHRASE[network],
	})
		.addOperation(new Contract(contractId).call(method, ...args.map(toScVal)))
		.setTimeout(30)
		.build()

	let simulation: Api.SimulateTransactionResponse
	try {
		simulation = await server.simulateTransaction(tx)
	} catch (error) {
		throw new SorobanUnreachable(String(error))
	}

	if (Api.isSimulationError(simulation)) {
		throw new ContractRefused(simulation.error, refusalCode(simulation.error))
	}
	if (!simulation.result?.retval) {
		throw new SorobanUnreachable(`${method} returned nothing`)
	}
	return scValToNative(simulation.result.retval) as T
}

/**
 * Calls a contract and waits for the ledger to take it.
 *
 * The signature comes from the custodian, so this only works for an account
 * whose key the custodian holds, which is every Rinde account and nothing
 * else. The outcome goes in the signing log either way.
 */
export async function invoke(
	account: ChainAccount,
	contractId: string,
	method: string,
	args: Arg[],
	note: { action: string; ip?: string | null; userAgent?: string | null },
): Promise<string> {
	const keeper = custodian()
	const server = new Server(RPC_URL[account.network])

	const fail = async (outcome: "refused" | "failed", detail: string) => {
		await logSigning({
			accountId: account.accountId,
			chain: account.chain,
			network: account.network,
			action: note.action,
			custodian: keeper.name,
			outcome,
			detail: detail.slice(0, 500),
			ip: note.ip,
			userAgent: note.userAgent,
		})
	}

	let prepared: string
	try {
		const source = await server.getAccount(account.publicKey)
		const tx = new TransactionBuilder(source, {
			fee: (Number(BASE_FEE) * 100).toString(),
			networkPassphrase: NETWORK_PASSPHRASE[account.network],
		})
			.addOperation(new Contract(contractId).call(method, ...args.map(toScVal)))
			.setTimeout(60)
			.build()
		prepared = (await server.prepareTransaction(tx)).toXDR()
	} catch (error) {
		const text = String(error)
		const code = refusalCode(text)
		if (code !== null) {
			await fail("refused", text)
			throw new ContractRefused(text, code)
		}
		await fail("failed", text)
		throw new SorobanUnreachable(text)
	}

	const signed = await keeper.sign({
		keyRef: account.keyRef,
		publicKey: account.publicKey,
		xdr: prepared,
		network: account.network,
	})

	const sent = await server.sendTransaction(
		TransactionBuilder.fromXDR(signed, NETWORK_PASSPHRASE[account.network]),
	)
	if (sent.status === "ERROR") {
		const text = JSON.stringify(sent.errorResult ?? sent.status)
		await fail("failed", text)
		throw new SorobanUnreachable(text)
	}

	const settled = await server.pollTransaction(sent.hash, { attempts: 20 })
	if (settled.status !== Api.GetTransactionStatus.SUCCESS) {
		const text = `${settled.status}: ${JSON.stringify(
			"resultXdr" in settled ? settled.status : settled,
		).slice(0, 300)}`
		await fail("failed", text)
		throw new SorobanUnreachable(text)
	}

	await logSigning({
		accountId: account.accountId,
		chain: account.chain,
		network: account.network,
		action: note.action,
		custodian: keeper.name,
		outcome: "signed",
		detail: sent.hash,
		ip: note.ip,
		userAgent: note.userAgent,
	})
	return sent.hash
}
