import {
	Account,
	Address,
	BASE_FEE,
	Contract,
	SorobanDataBuilder,
	TransactionBuilder,
	nativeToScVal,
	scValToNative,
	xdr,
} from "@stellar/stellar-sdk"
import { NULL_ACCOUNT } from "@stellar/stellar-sdk/contract"
import { Api, Server, assembleTransaction } from "@stellar/stellar-sdk/rpc"
import type { ChainAccount } from "./chain-accounts.js"
import { logSigning } from "./chain-accounts.js"
import { custodianFor } from "./custody/index.js"
import { NETWORK_PASSPHRASE } from "./custody/local.js"
import type { Network } from "./custody/types.js"
import { fateOf } from "./stellar.js"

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
/**
 * Sent, and nobody can say yet whether it landed.
 *
 * Kept apart from unreachable, because every caller that catches that one
 * tells the person nothing moved, and here that would be a guess.
 */
export class SorobanUnconfirmed extends Error {
	constructor(readonly hash: string) {
		super("Stellar has not confirmed that yet. Check your balance before trying again.")
	}
}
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

export type Arg =
	| { address: string }
	| { i128: bigint }
	| { u32: number }
	| { u64: bigint }
	| { bool: boolean }
	| { string: string }
	/** A Soroban `Bytes`, of any length. A CCTP message is one of these. */
	| { bytes: Uint8Array }
	/** A `Symbol`. An enum variant's name goes in as one of these. */
	| { symbol: string }
	| { vec: Arg[] }
	/** A contract struct. Soroban stores one as a map keyed by symbol. */
	| { struct: Record<string, Arg> }

function toScVal(arg: Arg): xdr.ScVal {
	if ("address" in arg) return new Address(arg.address).toScVal()
	if ("i128" in arg) return nativeToScVal(arg.i128, { type: "i128" })
	if ("u32" in arg) return nativeToScVal(arg.u32, { type: "u32" })
	if ("u64" in arg) return nativeToScVal(arg.u64, { type: "u64" })
	if ("bool" in arg) return xdr.ScVal.scvBool(arg.bool)
	/* `Bytes` and not `BytesN`. A CCTP message has no fixed length, and the
	   host treats the two as different types. */
	if ("bytes" in arg) return xdr.ScVal.scvBytes(Buffer.from(arg.bytes))
	/* A Soroban `String`, not a `Symbol`. The two are different types on the
	   host and a contract that wants one will refuse the other. */
	if ("string" in arg) return nativeToScVal(arg.string, { type: "string" })
	if ("symbol" in arg) return xdr.ScVal.scvSymbol(arg.symbol)
	if ("vec" in arg) return xdr.ScVal.scvVec(arg.vec.map(toScVal))
	/* A struct's fields have to go in by sorted symbol, because that is the
	   order the host expects and an unsorted map is not the same value. */
	return xdr.ScVal.scvMap(
		Object.keys(arg.struct)
			.sort()
			.map(
				(key) =>
					new xdr.ScMapEntry({
						key: xdr.ScVal.scvSymbol(key),
						val: toScVal(arg.struct[key]!),
					}),
			),
	)
}

/** The contract error number out of a simulation that came back as a failure. */
function refusalCode(text: string): number | null {
	const match = /Error\(Contract, #(\d+)\)/.exec(text)
	return match ? Number(match[1]) : null
}

/**
 * How much slack to leave on top of what the simulation measured.
 *
 * A simulation is a measurement of one ledger, and the transaction lands on a
 * later one. Blend accrues interest per second, so by the time a withdrawal
 * executes the arithmetic has moved and the call costs a few more CPU
 * instructions than it did a moment ago. Soroban does not round up for you: it
 * fails the whole transaction with "operation instructions exceeds amount
 * specified", which is how the first live Blend payment died, over by 44
 * instructions out of 1.8 million.
 *
 * A third is far more than that gap and still nothing in fee terms, since the
 * resource fee is a fraction of a cent either way. Paying a rounding error to
 * never see this again is the right trade.
 */
const RESOURCE_SLACK = 1.33

type Resources = { instructions: number; diskReadBytes: number; writeBytes: number }

/**
 * The three resource numbers off a simulation's transaction data.
 *
 * The SDK's types call these methods and the runtime hands them back as plain
 * properties, so both are read. A wrong guess here would be silent: the slack
 * would come out as NaN and the padding would quietly do nothing, which is the
 * exact bug it exists to prevent.
 */
function resourcesOf(data: xdr.SorobanTransactionData): Resources {
	const unwrap = (value: unknown): unknown =>
		typeof value === "function" ? (value as () => unknown)() : value
	const held = unwrap((data as unknown as { resources: unknown }).resources) as Record<
		string,
		unknown
	>
	const read = (key: string) => {
		const value = Number(unwrap(held[key]))
		if (!Number.isFinite(value)) throw new SorobanUnreachable(`could not read ${key}`)
		return value
	}
	return {
		instructions: read("instructions"),
		diskReadBytes: read("diskReadBytes"),
		writeBytes: read("writeBytes"),
	}
}

/**
 * The largest number the transaction's fee field can hold.
 *
 * assembleTransaction adds the inclusion fee and the resource fee together and
 * puts the total in a uint32. Past this it does not clamp or warn, it throws,
 * and the throw surfaces to the person as "could not reach Stellar", which is
 * not what happened.
 */
const MAX_FEE = 4_294_967_295

/** The simulation's own numbers, with room to move. */
function withSlack(
	simulation: Api.SimulateTransactionSuccessResponse,
	inclusionFee: number,
) {
	const measured = Number(simulation.minResourceFee ?? "0")
	const padded = Math.ceil(measured * RESOURCE_SLACK)

	/* The slack is a courtesy against a ledger moving underneath us, so it is
	   dropped rather than allowed to tip a transaction over the fee ceiling.
	   A call measured just under the edge would otherwise be refused for the
	   padding alone, which is a worse failure than the drift it guards. */
	if (inclusionFee + padded > MAX_FEE) return simulation

	const built = simulation.transactionData.build()
	const resources = resourcesOf(built)
	const data = new SorobanDataBuilder(built)
		.setResources(
			Math.ceil(resources.instructions * RESOURCE_SLACK),
			resources.diskReadBytes,
			resources.writeBytes,
		)
		.setResourceFee(BigInt(padded))
	return { ...simulation, transactionData: data }
}

/**
 * Whatever a failed transaction will say about itself.
 *
 * Soroban puts the real reason in the diagnostic events of the result meta,
 * not in the status, so those are read first and the raw XDR is the fallback.
 */
function failureDetail(settled: Api.GetTransactionResponse): string {
	try {
		const events =
			"diagnosticEventsXdr" in settled ? (settled.diagnosticEventsXdr ?? []) : []
		/* Dozens of events come back and all but one are the call tree. The
		   one that matters carries an `error` topic, so that is the one kept;
		   joining the lot would bury it past any sensible log line. */
		const errors = events
			.map((event) => JSON.stringify(event))
			.filter((text) => text.includes('"error"') || text.includes("Error("))
		if (errors.length > 0) return errors.join(" ").slice(0, 600)
	} catch {
		/* No diagnostics on this response. The raw result still says something. */
	}
	try {
		if ("resultXdr" in settled && settled.resultXdr) {
			return settled.resultXdr.toXDR("base64").slice(0, 600)
		}
	} catch {
		/* Nothing to add. */
	}
	return "no detail"
}

/**
 * Reads a contract, without a key and without touching the ledger.
 *
 * Nothing is submitted. If the simulation says the call would fail, that is a
 * refusal from the contract, not a network problem, and it is reported as one.
 */
/**
 * How long a call to the network may take before we stop waiting.
 *
 * The Soroban client has no timeout of its own: an RPC node that accepts the
 * connection and then says nothing holds the request, the database connection
 * behind it and a slot in the pool, until the person gives up and tries again,
 * which takes another one. A handful of those is the whole API.
 *
 * Sending is given longer than reading, and the wait is on our side only. A
 * transaction that times out here may still land, which is why the hash is
 * written down before it goes.
 */
const RPC_TIMEOUT_MS = 20_000
const SEND_TIMEOUT_MS = 45_000

class NetworkTooSlow extends Error {
	constructor(what: string, ms: number) {
		super(`The network did not answer within ${Math.round(ms / 1000)} seconds while ${what}.`)
	}
}

function slow<T>(work: Promise<T>, what: string, ms = RPC_TIMEOUT_MS): Promise<T> {
	let timer: NodeJS.Timeout
	const limit = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new NetworkTooSlow(what, ms)), ms)
	})
	return Promise.race([work, limit]).finally(() => clearTimeout(timer)) as Promise<T>
}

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
		simulation = await slow(server.simulateTransaction(tx), "reading the contract")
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
	const keeper = custodianFor(account.custodian)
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
		const source = await slow(server.getAccount(account.publicKey), "looking up the account")
		const tx = new TransactionBuilder(source, {
			fee: (Number(BASE_FEE) * 100).toString(),
			networkPassphrase: NETWORK_PASSPHRASE[account.network],
		})
			.addOperation(new Contract(contractId).call(method, ...args.map(toScVal)))
			.setTimeout(60)
			.build()

		/* Simulated and assembled by hand rather than with prepareTransaction,
		   because the only thing that goes in between is the slack above, and
		   without it a contract that moves between ledgers fails outright. */
		const simulation = await slow(server.simulateTransaction(tx), "working out what the call costs")
		if (Api.isSimulationError(simulation)) {
			throw new ContractRefused(simulation.error, refusalCode(simulation.error))
		}

		/* A call can cost more than the fee field can carry, whatever we do
		   with the slack: the fund's deposit has been measured at 31 billion
		   stroops when its accrual had gone a week untouched. Said plainly
		   here, because the alternative is a uint32 overflow out of the SDK
		   reported to the person as a network problem. */
		const inclusionFee = Number(tx.fee)
		if (inclusionFee + Number(simulation.minResourceFee ?? "0") > MAX_FEE) {
			throw new ContractRefused(
				"That costs more in network fees than one transaction can carry. Nothing moved.",
				null,
			)
		}
		prepared = assembleTransaction(tx, withSlack(simulation, inclusionFee))
			.build()
			.toXDR()
	} catch (error) {
		if (error instanceof ContractRefused) {
			await fail("refused", error.message)
			throw error
		}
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

	const tx = TransactionBuilder.fromXDR(signed, NETWORK_PASSPHRASE[account.network])
	const hash = Buffer.from(tx.hash()).toString("hex")
	const maxTime = Number(("timeBounds" in tx ? tx.timeBounds?.maxTime : undefined) ?? 0)

	/* Written down before it is sent, not after. Everything above this line
	   can be retried for free; from here on a transaction exists, signed by
	   our custodian, and a process that dies now must not take the only
	   knowledge of it with it. A borrow is the case that stings: the debt
	   lands on chain and, with no row here, nothing of ours ever knew. */
	await logSigning({
		accountId: account.accountId,
		chain: account.chain,
		network: account.network,
		action: note.action,
		custodian: keeper.name,
		outcome: "sent",
		detail: hash,
		ip: note.ip,
		userAgent: note.userAgent,
	})

	let settled: Api.GetTransactionResponse | null = null
	try {
		const sent = await slow(server.sendTransaction(tx), "sending the transaction", SEND_TIMEOUT_MS)
		if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
			/* Refused at the door, so it was never in the queue. */
			const text = JSON.stringify(sent.errorResult ?? sent.status)
			await fail("failed", text)
			throw new SorobanUnreachable(text)
		}
		settled = await slow(server.pollTransaction(hash, { attempts: 20 }), "waiting for the ledger to close", SEND_TIMEOUT_MS)
	} catch (error) {
		if (error instanceof SorobanUnreachable) throw error
		/* A lost reply. Settled below, by hash. */
	}

	if (!settled || settled.status === Api.GetTransactionStatus.NOT_FOUND) {
		const fate = await fateOf(hash, maxTime, account.network)
		if (fate === "unknown") {
			await fail("failed", `unconfirmed ${hash}`)
			throw new SorobanUnconfirmed(hash)
		}
		if (fate !== "landed") {
			await fail("failed", `${fate} ${hash}`)
			throw new SorobanUnreachable(`${fate} ${hash}`)
		}
	} else if (settled.status !== Api.GetTransactionStatus.SUCCESS) {
		/* A transaction that simulated clean can still fail on the ledger,
		   because the ledger moved underneath it. The contract's own reason is
		   in the diagnostic events, so it is dug out rather than thrown away:
		   "the pool is fully lent out" is something a person can act on and
		   "FAILED" is not. */
		const text = `${settled.status}: ${failureDetail(settled)}`
		const code = refusalCode(text)
		await fail(code === null ? "failed" : "refused", text)
		if (code !== null) throw new ContractRefused(text, code)
		throw new SorobanUnreachable(text)
	}

	await logSigning({
		accountId: account.accountId,
		chain: account.chain,
		network: account.network,
		action: note.action,
		custodian: keeper.name,
		outcome: "signed",
		detail: hash,
		ip: note.ip,
		userAgent: note.userAgent,
	})
	return hash
}
