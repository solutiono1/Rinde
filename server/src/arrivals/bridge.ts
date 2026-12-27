import { encodeFunctionData, parseAbi } from "viem"
import { chainInfo, toUnits } from "../chains.js"
import type { ChainAccount } from "../chain-accounts.js"
import { logSigning } from "../chain-accounts.js"
import type { Chain, Network } from "../custody/types.js"
import {
	CCTP_DOMAINS,
	evmCctp,
	FINALITY,
	hookFor,
	MAX_FEE,
	mintTarget,
} from "./cctp.js"
import {
	endpointFor,
	ethCall,
	rpc,
	EvmReverted,
	planTransaction,
	receiptFor,
	sendTransaction,
	type EvmSend,
} from "./evm.js"
import { fuelDoor } from "./gas.js"

/**
 * Burning dollars on the chain they landed on, so they can appear on Stellar.
 *
 * This is the leg every job used to stop short of. A watcher saw USDC on a
 * door, the row said so, and nothing moved it, because moving it needs a
 * signature on that chain and there was no way to make one. There is now.
 *
 * Two calls, in order, and each one is checked before it is made:
 *
 *   1. `approve`, so the TokenMessenger may take the USDC. Skipped when the
 *      allowance is already enough, which it is on every transfer after the
 *      first from the same door.
 *   2. `depositForBurnWithHook`, which burns it and tells Circle where it is
 *      going.
 *
 * The thing that is easy to get fatally wrong is who the burn is addressed
 * to. CCTP reads `mintRecipient` as a contract address, always, and a Stellar
 * G account put there mints to nothing that can be recovered. So the
 * recipient is the forwarder contract and the person's address rides in the
 * hook. `cctp.ts` holds that detail with the warning attached; this file only
 * ever calls `mintTarget` and `hookFor` and never builds either by hand.
 */

const USDC_ABI = parseAbi([
	"function balanceOf(address owner) view returns (uint256)",
	"function allowance(address owner, address spender) view returns (uint256)",
	"function approve(address spender, uint256 amount) returns (bool)",
])

const MESSENGER_ABI = parseAbi([
	"function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
])

/**
 * What a burn costs when the chain will not estimate it.
 *
 * It will not, before the allowance exists, because the call it is being
 * asked to measure would revert. Measured against a real CCTP v2 burn rather
 * than guessed, and generous, since an over-estimate costs nothing: under
 * EIP-1559 the unused gas is simply not spent.
 */
const BURN_GAS = 400_000n
const APPROVE_GAS = 120_000n

export class BridgeBlocked extends Error {}

export type Burn = { hash: string; approveHash: string | null }

/** Only these can burn. Solana's instruction set is nothing like this one. */
export function canBurn(chain: Chain, network: Network) {
	const info = chainInfo(chain)
	return Boolean(
		info.kind === "evm" && info.rpc[network] && info.stablecoin[network] && evmCctp(network),
	)
}

function word(hex: string) {
	return BigInt(hex === "0x" ? "0x0" : hex)
}

/**
 * Carries one arrival from its source chain to Stellar's doorstep.
 *
 * Returns when the burn is on the chain and its receipt says it worked.
 * Everything after that is Circle's, and `attestationFor` is where the job
 * picks it up again.
 *
 * Every refusal is a `BridgeBlocked` with a sentence on it, because the row
 * is read by a person and "revert" is not a sentence. Anything else thrown
 * from here is the network being unreachable, which the caller retries.
 */
export async function burnToStellar(input: {
	/** The door the money landed on. */
	door: ChainAccount
	/** Where it is going, on Stellar. The person's own address. */
	recipient: string
	/** In Stellar's seven places, as the job row holds it. */
	amount: string
}): Promise<Burn> {
	const { door } = input
	const info = chainInfo(door.chain)
	const url = info.rpc[door.network]
	const token = info.stablecoin[door.network]
	const contracts = evmCctp(door.network)

	if (!url || !token || !contracts) {
		throw new BridgeBlocked(
			`The corridor from ${info.label} is not wired on ${door.network}.`,
		)
	}

	const units = toUnits(input.amount, info.decimals)
	if (units <= 0n) throw new BridgeBlocked("There is nothing to carry.")

	const held = word(
		await ethCall(
			url,
			token,
			encodeFunctionData({
				abi: USDC_ABI,
				functionName: "balanceOf",
				args: [door.publicKey as `0x${string}`],
			}),
		),
	)
	if (held < units) {
		/* The watcher saw this land, so if it is gone the row and the chain
		   disagree and guessing which is right would be worse than stopping. */
		throw new BridgeBlocked(
			`The door on ${info.label} holds ${held} of the ${units} this transfer is for.`,
		)
	}

	/* The custodian that holds this door's key, not whichever backend is
	   active now. The signing log is the audit trail, so naming the wrong
	   signer in it would be worse than not logging at all. */
	const note = { chain: door.chain, network: door.network, custodian: door.custodian }
	const log = (action: string, outcome: "signed" | "refused" | "failed", detail: string) =>
		logSigning({ accountId: door.accountId, action, outcome, detail: detail.slice(0, 500), ...note })

	/* ------------------------------------------------------------ approve */

	let approveHash: string | null = null
	const allowed = word(
		await ethCall(
			url,
			token,
			encodeFunctionData({
				abi: USDC_ABI,
				functionName: "allowance",
				args: [door.publicKey as `0x${string}`, contracts.tokenMessenger as `0x${string}`],
			}),
		),
	)

	if (allowed < units) {
		const send: EvmSend = {
			chain: door.chain,
			network: door.network,
			keyRef: door.keyRef,
			custodian: door.custodian,
			address: door.publicKey,
			to: token,
			data: encodeFunctionData({
				abi: USDC_ABI,
				functionName: "approve",
				args: [contracts.tokenMessenger as `0x${string}`, units],
			}),
			gasFallback: APPROVE_GAS,
		}
		approveHash = await run(send, "arrival.approve", log)
	}

	/* --------------------------------------------------------------- burn */

	const data = encodeFunctionData({
		abi: MESSENGER_ABI,
		functionName: "depositForBurnWithHook",
		args: [
			units,
			CCTP_DOMAINS.stellar,
			mintTarget(door.network),
			token as `0x${string}`,
			/* The same contract as the recipient, so the forwarder is the only
			   thing that can complete this and pay the person. */
			mintTarget(door.network),
			MAX_FEE,
			FINALITY.standard,
			hookFor(input.recipient),
		],
	})

	const hash = await run(
		{
			chain: door.chain,
			network: door.network,
			keyRef: door.keyRef,
			custodian: door.custodian,
			address: door.publicKey,
			to: contracts.tokenMessenger,
			data,
			gasFallback: BURN_GAS,
		},
		"arrival.burn",
		log,
	)

	return { hash, approveHash }
}

/**
 * Fuel it, sign it, send it, and read the receipt before calling it done.
 *
 * Shared by both calls because both need all four steps and a half-applied
 * version of this is how a transfer ends up having spent gas on an approve
 * nobody checked.
 */
async function run(
	send: EvmSend,
	action: string,
	log: (action: string, outcome: "signed" | "refused" | "failed", detail: string) => Promise<void>,
) {
	const info = chainInfo(send.chain)
	const url = endpointFor(send.chain, send.network)

	let plan
	try {
		plan = await planTransaction(send)
	} catch (error) {
		if (error instanceof EvmReverted) {
			await log(action, "refused", error.message)
			throw new BridgeBlocked(`${info.label} rejected the call: ${error.message}`)
		}
		throw error
	}

	const fuelled = await fuelDoor({
		chain: send.chain,
		network: send.network,
		door: send.address,
		needs: plan.budget,
	})
	if (!fuelled.ok) {
		await log(action, "failed", fuelled.why)
		throw new BridgeBlocked(fuelled.why)
	}

	let hash: string
	try {
		hash = await sendTransaction(send, plan)
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error)
		await log(action, error instanceof EvmReverted ? "refused" : "failed", why)
		if (error instanceof EvmReverted) {
			throw new BridgeBlocked(`${info.label} rejected the call: ${why}`)
		}
		throw error
	}

	const receipt = await receiptFor(url, hash)
	if (!receipt) {
		await log(action, "failed", `${hash} is still pending`)
		throw new BridgeBlocked(`${hash} on ${info.label} has not been mined yet.`)
	}
	if (!receipt.ok) {
		await log(action, "failed", `${hash} reverted`)
		throw new BridgeBlocked(`${hash} on ${info.label} reverted on chain.`)
	}

	await log(action, "signed", hash)
	return hash
}

/* ------------------------------------------------------------- recovery */

/** keccak256 of the v2 DepositForBurn event, checked against a real log. */
const DEPOSIT_TOPIC = "0x0c8c1cbdc5190613ebd485511d4e2812cfa45eecb79d845893331fedad5130a5"

/** As much as a public endpoint will serve in one call, on the strictest one. */
const LOG_SPAN = 200n
/** Roughly an hour on a two second chain, which is longer than any crash. */
const LOG_WINDOW = 2_000n

/**
 * Asks the chain whether this door has already burned.
 *
 * This exists for exactly one situation and it is the dangerous one. A job
 * claimed the bridging leg, the process died, and now nobody knows whether
 * the burn was broadcast. Retrying would burn a second time and that is
 * somebody's money gone; refusing to retry would strand a transfer that never
 * started. Neither guess is acceptable, so the chain is asked.
 *
 * It can be asked because the depositor is an indexed field on the event, so
 * "has this address burned recently" is one filtered query and not a scan.
 *
 * Returns the transaction hash of the most recent burn from this door, or
 * null when there is none in the window. Null means it is safe to burn.
 */
export async function findBurn(door: ChainAccount): Promise<string | null> {
	const contracts = evmCctp(door.network)
	const url = chainInfo(door.chain).rpc[door.network]
	if (!contracts || !url) return null

	const head = BigInt(await rpc<string>(url, "eth_blockNumber", []))
	const floor = head > LOG_WINDOW ? head - LOG_WINDOW : 0n
	const depositor = `0x${door.publicKey.toLowerCase().replace("0x", "").padStart(64, "0")}`

	for (let to = head; to > floor; to -= LOG_SPAN) {
		const from = to - LOG_SPAN > floor ? to - LOG_SPAN : floor
		const logs = await rpc<{ transactionHash: string }[]>(url, "eth_getLogs", [
			{
				address: contracts.tokenMessenger,
				fromBlock: `0x${from.toString(16)}`,
				toBlock: `0x${to.toString(16)}`,
				/* Topic 1 is the burn token and topic 2 is the depositor, so
				   leaving the first open and pinning the second asks exactly
				   "what has this door burned". */
				topics: [DEPOSIT_TOPIC, null, depositor],
			},
		])
		const latest = logs[logs.length - 1]
		if (latest) return latest.transactionHash
	}
	return null
}
