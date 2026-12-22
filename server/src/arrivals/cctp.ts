import { StrKey } from "@stellar/stellar-sdk"
import { ALL_CHAINS, chainInfo } from "../chains.js"
import type { Chain, Network } from "../custody/types.js"

/**
 * The corridor that carries dollars to Stellar.
 *
 * CONTEXT.md locked liquidate-then-bridge: whatever lands on a source chain
 * is turned into a stablecoin there, and only the stablecoin crosses. That
 * keeps Rinde holding cash across chains and never a security, which is the
 * whole legal argument. This file is the "and only the stablecoin crosses"
 * half.
 *
 * The corridor is Circle's CCTP, and that choice is checked rather than
 * assumed. Every constant below was read off the chain on 2026-12-22, not off
 * a page and not from memory:
 *
 *   - Stellar's MessageTransmitter answers 27 to `get_local_domain`, so the
 *     destination domain is 27.
 *   - Its `get_version` is 1 and the forwarder's expected message and burn
 *     message versions are both 1, which is CCTP v2.
 *   - The forwarder's `get_message_transmitter` and
 *     `get_token_messenger_minter` return exactly the two ids below, so the
 *     three contracts are each other's and not a mismatched set.
 *   - On the EVM side, `localDomain()` on the MessageTransmitter returns 0 on
 *     Sepolia, 6 on Base Sepolia and 7 on Amoy, matching `chains.ts`, and the
 *     TokenMessenger's `localMessageTransmitter()` points back at it.
 *   - `feeRecipient()` answers on the TokenMessenger, which only exists on v2,
 *     so the seven and eight argument calls are the right ABI.
 *
 * Why CCTP and not a bridge: CCTP burns on one chain and mints on the other,
 * so there is no wrapped asset and no bridge's own solvency between a person
 * and their money. What lands on Stellar is Circle's USDC, the same USDC a
 * bank would send.
 */

/**
 * Circle's domain per chain, derived rather than restated.
 *
 * This used to be a second literal list beside the one in `chains.ts`. Two
 * lists of the same numbers is how a chain ends up with the right domain in
 * one file and a stale one in the other, and a wrong domain here does not
 * fail loudly: it addresses a burn to the wrong chain, which is money gone.
 * So the table has one home, `chains.ts`, and this reads it.
 */
export const CCTP_DOMAINS: Record<Chain, number> = Object.fromEntries(
	ALL_CHAINS.map((chain) => [chain, chainInfo(chain).cctpDomain]),
) as Record<Chain, number>

/**
 * Circle's testnet contracts.
 *
 * Every EVM testnet shares one deployment address per contract, which looks
 * like a copy and paste error and is not: Circle deploys CCTP v2 to the same
 * address on each EVM chain on purpose, and all three were read back with
 * `eth_getCode` to be sure.
 */
export const CCTP_TESTNET = {
	evm: {
		tokenMessenger: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
		messageTransmitter: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
	},
	stellar: {
		tokenMessengerMinter: "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
		messageTransmitter: "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
		forwarder: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
	},
} as const

/**
 * What CCTP mints on Stellar, as a contract.
 *
 * Testnet was read off the chain: the SAC answers "USDC" to `symbol()`, 7 to
 * `decimals()`, and names its issuer in `name()`. It is a classic Stellar
 * asset wrapped as a contract, which is the part that matters downstream,
 * because a classic asset needs a trustline before anybody can hold it.
 *
 * Mainnet is deliberately null. Nobody has read the mainnet ids off the
 * mainnet chain, and a constant copied across from testnet is how real money
 * goes to an address nobody owns.
 */
export const CCTP_USDC: Record<Network, { contract: string; issuer: string } | null> = {
	testnet: {
		contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
		issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
	},
	mainnet: null,
}

/** The Stellar contracts, where they have been verified. Null elsewhere. */
export function stellarCctp(network: Network) {
	return network === "testnet" ? CCTP_TESTNET.stellar : null
}

/** The EVM contracts, where they have been verified. Null elsewhere. */
export function evmCctp(network: Network) {
	return network === "testnet" ? CCTP_TESTNET.evm : null
}

/**
 * How finished the source chain has to be before Circle will attest.
 *
 * Standard waits for the source chain's own finality and costs nothing. Fast
 * attests in seconds and Circle takes a fee for fronting it, which on a real
 * testnet burn was 239,634 of 10,000,000, or about 2.4 per cent.
 *
 * Rinde takes standard. The money is on its way into a lending position, not
 * through a checkout, so minutes are free and a percent is not. `maxFee` is
 * zero to match: a standard transfer has no fee to pay, and a non-zero
 * allowance here would be permission to take one.
 */
export const FINALITY = { fast: 1000, standard: 2000 } as const
export const MAX_FEE = 0n

/**
 * Circle's attestation service. Both hosts were called and both answered.
 *
 * A burn is not spendable on the far side until Circle signs it, so this is
 * the wait a person sees as "on its way" and it is somebody else's service,
 * not ours.
 */
export const IRIS: Record<Network, string> = {
	testnet: "https://iris-api-sandbox.circle.com",
	mainnet: "https://iris-api.circle.com",
}

/**
 * A Stellar contract id as the 32 bytes an EVM call wants.
 *
 * Both a contract id and an account id are 32 bytes under their StrKey
 * encoding, so this is a decode and not a hash.
 */
export function contractBytes32(contractId: string): `0x${string}` {
	if (!StrKey.isValidContract(contractId)) {
		throw new Error(`${contractId} is not a Stellar contract id.`)
	}
	return `0x${Buffer.from(StrKey.decodeContract(contractId)).toString("hex")}`
}

/**
 * Where a burn bound for Stellar is addressed, and it is not the person.
 *
 * This is the one place in the corridor where a wrong value destroys money
 * rather than failing. CCTP reads `mintRecipient` as a contract, always, so a
 * burn addressed to somebody's G account mints to nothing and Circle's own
 * documentation says those funds cannot be recovered. The recipient goes in
 * the hook instead, and the forwarder reads it there.
 *
 * `destinationCaller` is the same address, which is what makes the forwarder
 * the only thing that can complete the transfer. Anyone may submit it, but
 * only through the contract that then pays the person.
 */
export function mintTarget(network: Network): `0x${string}` {
	const contracts = stellarCctp(network)
	if (!contracts) {
		throw new Error(`The Stellar CCTP contracts are not verified on ${network}.`)
	}
	return contractBytes32(contracts.forwarder)
}

/** Where the hook's own fields stop and the address starts. */
const HOOK_HEADER = 32
/** The only hook layout the deployed forwarder understands. */
const HOOK_VERSION = 0

/**
 * The hook that tells the forwarder who the money is for.
 *
 * Twenty-four zero bytes, then the layout version, then the length, then the
 * address as the text a person would paste. It carries a G account, a C
 * contract or an M muxed address, which is why it is text and not 32 decoded
 * bytes: those three are not the same kind of thing and only the strkey says
 * which one this is.
 */
export function hookFor(recipient: string): `0x${string}` {
	const address = Buffer.from(recipient, "utf8")
	const hook = Buffer.alloc(HOOK_HEADER + address.length)
	hook.writeUInt32BE(HOOK_VERSION, 24)
	hook.writeUInt32BE(address.length, 28)
	address.copy(hook, HOOK_HEADER)
	return `0x${hook.toString("hex")}`
}

/** Reads a hook back, so a test can check the bytes rather than trust them. */
export function readHook(hook: string): { version: number; recipient: string } {
	const bytes = Buffer.from(hook.replace(/^0x/, ""), "hex")
	if (bytes.length < HOOK_HEADER) throw new Error("That hook is too short to read.")
	const length = bytes.readUInt32BE(28)
	return {
		version: bytes.readUInt32BE(24),
		recipient: bytes.subarray(HOOK_HEADER, HOOK_HEADER + length).toString("utf8"),
	}
}

export class AttestationPending extends Error {}
export class IrisUnavailable extends Error {}

export type Attestation = {
	/** The message the destination chain verifies, 0x hex. */
	message: `0x${string}`
	/** Circle's signatures over it, 0x hex. */
	attestation: `0x${string}`
	/** Circle's own name for this transfer, useful in a log line. */
	eventNonce: string
	destinationDomain: number
	/** What is actually minted, after whatever Circle took. */
	amount: string
	feeTaken: string
}

type IrisMessage = {
	message?: string
	attestation?: string
	eventNonce?: string
	status?: string
	decodedMessage?: { destinationDomain?: string }
	decodedMessageBody?: { amount?: string; feeExecuted?: string }
}

/**
 * Asks Circle whether it has signed a burn yet.
 *
 * Three answers and they are different kinds of thing, so they are different
 * outcomes rather than one nullable return. Signed, which is the attestation.
 * Not yet, which is a wait and not a failure. And unreachable, which is
 * Circle's problem and must not look like either of the other two, because a
 * burn that has happened does not un-happen because an API timed out.
 *
 * The response shape here was read off a real sandbox reply to a real Base
 * Sepolia burn, not from documentation: `messages[0]` with `message`,
 * `attestation`, `eventNonce`, `status` and a decoded copy beside them, and a
 * 404 for a hash Circle has never seen.
 */
export async function attestationFor(
	network: Network,
	sourceDomain: number,
	transactionHash: string,
): Promise<Attestation> {
	const url = `${IRIS[network]}/v2/messages/${sourceDomain}?transactionHash=${transactionHash}`

	let response: Response
	try {
		response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
	} catch (error) {
		throw new IrisUnavailable(String(error))
	}

	if (response.status === 404) {
		/* Circle has not indexed the burn yet. Normal for the first seconds
		   after it lands, and not a sign that anything is wrong. */
		throw new AttestationPending("Circle has not seen the burn yet.")
	}
	if (!response.ok) {
		throw new IrisUnavailable(`Circle answered ${response.status}.`)
	}

	let body: { messages?: IrisMessage[] }
	try {
		body = (await response.json()) as { messages?: IrisMessage[] }
	} catch (error) {
		throw new IrisUnavailable(String(error))
	}

	const found = body.messages?.[0]
	if (!found) throw new AttestationPending("Circle has no message for that burn yet.")
	if (found.status !== "complete" || !found.message || !found.attestation) {
		throw new AttestationPending(`Circle says ${found.status ?? "nothing"} so far.`)
	}

	return {
		message: found.message as `0x${string}`,
		attestation: found.attestation as `0x${string}`,
		eventNonce: found.eventNonce ?? "",
		destinationDomain: Number(found.decodedMessage?.destinationDomain ?? -1),
		amount: found.decodedMessageBody?.amount ?? "0",
		feeTaken: found.decodedMessageBody?.feeExecuted ?? "0",
	}
}

/** What has to be built before every chain can cross on its own. */
export const CCTP_TODO = [
	"Solana. A burn there is an Anchor instruction over several program accounts, not an EVM call, so none of the signing or calldata here applies to it.",
	"The liquidation leg. CONTEXT.md says anything that is not already a stablecoin is sold on its own chain first. The watchers only see USDC today, so nothing reaches that leg, and when something does it needs a DEX aggregator per chain and a slippage rule somebody has signed off on.",
	"Mainnet contract ids, read off the mainnet chains rather than carried over from testnet, and mainnet gas budgeting, where a burn costs real money.",
	"A rule for a burn that attests but never mints, because that is the failure where somebody's money is real and in neither place. Today the job stops at `attesting` with the burn hash on it, which is recoverable by hand and nothing worse.",
] as const

export function corridor(chain: Chain) {
	return {
		from: chainInfo(chain).label,
		fromDomain: CCTP_DOMAINS[chain],
		to: "Stellar",
		toDomain: CCTP_DOMAINS.stellar,
	}
}
