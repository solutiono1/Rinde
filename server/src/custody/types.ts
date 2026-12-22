/**
 * What a custodian is, from the rest of the system's point of view.
 *
 * SECURITY.md section 2.1 is the plan: Turnkey holds the key across shares and
 * returns signatures, and no process of ours ever holds a whole private key.
 * Section 2.2 keeps envelope encryption documented as the fallback.
 *
 * This interface is what lets both exist without the rest of the code knowing
 * which one is behind it. Everything above it only ever sees a public key, a
 * reference, and a signature.
 */

/**
 * Where Rinde holds an address.
 *
 * Stellar is where money lives. The other four are doors: an address per
 * account per chain, so an inbound transfer is attributable without the
 * person doing anything extra, which is what `ARCHITECTURE.md` section 4
 * asks for in its first line.
 */
export type Chain =
	| "stellar"
	| "ethereum"
	| "base"
	| "polygon"
	| "solana"
	| "arbitrum"
	| "avalanche"
export type Network = "testnet" | "mainnet"

export type ProvisionedKey = {
	/** The address other people pay. Safe to show, safe to log. */
	publicKey: string
	/**
	 * What the custodian calls this key. With Turnkey, an id. With the local
	 * development custodian, the wrapped secret, which is exactly why that one
	 * refuses to start outside development.
	 */
	keyRef: string
}

export type SignRequest = {
	keyRef: string
	publicKey: string
	/** The transaction envelope to sign, base64 XDR. */
	xdr: string
	network: Network
}

/**
 * An EVM transaction, before it has a signature.
 *
 * Stellar signing takes a built envelope; EVM signing takes the fields and
 * produces the envelope, because the signature covers the chain id and there
 * is no envelope without it. So this is its own shape rather than a reuse of
 * `SignRequest`, and the custodian returns the raw signed transaction ready to
 * broadcast.
 *
 * Every number is a bigint. Gwei as a float is how a fee ends up off by a
 * factor of a thousand, and wei does not fit in a double.
 */
export type EvmSignRequest = {
	keyRef: string
	/** The 0x address the row holds, checked against the key before signing. */
	address: string
	chainId: number
	nonce: number
	to: string
	data: `0x${string}`
	value: bigint
	gas: bigint
	maxFeePerGas: bigint
	maxPriorityFeePerGas: bigint
}

export interface Custodian {
	/** A short name, stored on the row and shown in the console. */
	readonly name: string
	/** False when the backend has no credentials, so callers can say so. */
	readonly configured: boolean
	/** One sentence for a human about what is holding the keys. */
	describe(): string
	provision(accountId: string, chain: Chain, network: Network): Promise<ProvisionedKey>
	/** Returns the same envelope with our signature added. */
	sign(request: SignRequest): Promise<string>
	/**
	 * Returns a signed, broadcastable EVM transaction.
	 *
	 * Separate from `sign` because the two chains disagree about what a
	 * signature is over, and because a custodian can hold Stellar keys without
	 * holding EVM ones. One that cannot do this throws CustodianUnavailable,
	 * and the bridge leg stops with that sentence on the row.
	 */
	signEvm(request: EvmSignRequest): Promise<`0x${string}`>
}

export class CustodianUnavailable extends Error {}
