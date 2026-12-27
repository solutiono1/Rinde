import { TransactionBuilder } from "@stellar/stellar-sdk"
import { ApiKeyStamper } from "@turnkey/api-key-stamper"
import { TurnkeyClient } from "@turnkey/http"
import { serializeTransaction } from "viem"
import { chainInfo } from "../chains.js"
import { NETWORK_PASSPHRASE } from "./local.js"
import {
	CustodianUnavailable,
	type Chain,
	type Custodian,
	type EvmSignRequest,
	type Network,
	type ProvisionedKey,
	type SignRequest,
} from "./types.js"

/**
 * Turnkey. Real, and the thing that holds the keys when it is configured.
 *
 * SECURITY.md section 2.1: a sub-organization per account, a keypair generated
 * through their API, key shares they hold, signatures returned over their
 * signing API, and nothing but references in our Postgres. That is what this
 * does. No private key exists on our side at any point, which is the entire
 * difference from the local custodian.
 *
 * The request signing is theirs, not ours. Their API authenticates every call
 * with an `X-Stamp` header over the exact request body, and their published
 * documentation does not state the hash or the signature encoding behind it,
 * so writing that by hand would be guessing at cryptography. `@turnkey/http`
 * with `@turnkey/api-key-stamper` is their own code for it and is what runs
 * here.
 *
 * What is ours is the mapping, and it is the part worth reading:
 *
 *   - A key reference is `subOrganizationId:address`. Signing needs both,
 *     because `signWith` names the address and the request has to be made
 *     against the sub-organization that owns it.
 *   - Stellar signatures are ed25519 over the 32 byte transaction hash, so
 *     the payload is that hash and the hash function is
 *     HASH_FUNCTION_NOT_APPLICABLE. Their API rejects anything else for
 *     ed25519, because RFC 8032 hashes internally and a second hash would be
 *     a different signature.
 *   - EVM signatures are secp256k1 over the keccak of the serialized
 *     transaction, so the payload is the serialization and Turnkey applies
 *     HASH_FUNCTION_KECCAK256.
 */

const BASE_URL = "https://api.turnkey.com"

/**
 * Turnkey's own default derivation paths, from their wallets documentation.
 *
 * Worth one note, because it is a trap: the Stellar path is
 * m/44'/148'/0'/0'/0 and not the m/44'/148'/0' that SEP-5 made familiar. A
 * different path is a different key and therefore a different address, so
 * this follows what their API documents rather than what the ecosystem
 * usually writes.
 */
const DERIVATION: Record<string, { curve: string; addressFormat: string; path: string }> = {
	stellar: {
		curve: "CURVE_ED25519",
		addressFormat: "ADDRESS_FORMAT_XLM",
		path: "m/44'/148'/0'/0'/0",
	},
	evm: {
		curve: "CURVE_SECP256K1",
		addressFormat: "ADDRESS_FORMAT_ETHEREUM",
		path: "m/44'/60'/0'/0/0",
	},
	solana: {
		curve: "CURVE_ED25519",
		addressFormat: "ADDRESS_FORMAT_SOLANA",
		path: "m/44'/501'/0'/0'",
	},
}

export function turnkeyConfigured() {
	return Boolean(
		process.env.TURNKEY_ORGANIZATION_ID &&
			process.env.TURNKEY_API_PUBLIC_KEY &&
			process.env.TURNKEY_API_PRIVATE_KEY,
	)
}

/** The parent organization every sub-organization is created under. */
function parentOrganization() {
	const id = process.env.TURNKEY_ORGANIZATION_ID
	if (!id) {
		throw new CustodianUnavailable("TURNKEY_ORGANIZATION_ID is not set.")
	}
	return id
}

/**
 * `subOrganizationId:address`, split back apart.
 *
 * A reference that does not carry both halves came from a different custodian,
 * and signing it here would either fail confusingly or, worse, be attempted
 * against the wrong organization. So it is refused by shape.
 */
export function readKeyRef(keyRef: string): { organizationId: string; address: string } {
	const cut = keyRef.indexOf(":")
	if (cut <= 0 || cut === keyRef.length - 1) {
		throw new CustodianUnavailable(
			"That key reference is not a Turnkey reference, so Turnkey cannot sign for it.",
		)
	}
	return { organizationId: keyRef.slice(0, cut), address: keyRef.slice(cut + 1) }
}

/**
 * r and s, as 32 bytes each.
 *
 * Their API returns both as strings and documents neither a prefix nor a
 * width, so a short value is left padded rather than trusted to be whole: a
 * signature with a byte missing is not a weaker signature, it is a different
 * one, and it fails verification in a way that is tedious to trace.
 */
export function signatureBytes(r: string, s: string) {
	const clean = (value: string) => value.replace(/^0x/, "").padStart(64, "0")
	return Buffer.from(`${clean(r)}${clean(s)}`, "hex")
}

/**
 * The recovery id, as 0 or 1.
 *
 * Turnkey documents `v` as "00" otherwise, so 0 or 1 is what should arrive.
 * ECDSA recovery ids are also written 27 and 28 in plenty of places, and a
 * 27 passed through as a parity bit produces a transaction that serializes
 * and then recovers to the wrong address, which is a miserable thing to
 * debug. So both spellings are read and anything else is refused rather than
 * truncated into looking valid.
 */
export function recoveryId(v: string): 0 | 1 {
	const value = Number.parseInt(v.replace(/^0x/, ""), 16)
	if (value === 0 || value === 1) return value
	if (value === 27 || value === 28) return (value - 27) as 0 | 1
	throw new CustodianUnavailable(`Turnkey returned a recovery id of ${v}, which is not one we can use.`)
}

export class TurnkeyCustodian implements Custodian {
	readonly name = "turnkey"
	private client: TurnkeyClient | null = null

	get configured() {
		return turnkeyConfigured()
	}

	describe() {
		return "Keys are held by Turnkey across key shares. No whole private key exists on this server, and every signature is returned over their API."
	}

	private api() {
		if (this.client) return this.client
		if (!turnkeyConfigured()) {
			throw new CustodianUnavailable(
				"Turnkey is not configured. Set TURNKEY_ORGANIZATION_ID, TURNKEY_API_PUBLIC_KEY and TURNKEY_API_PRIVATE_KEY.",
			)
		}
		this.client = new TurnkeyClient(
			{ baseUrl: BASE_URL },
			new ApiKeyStamper({
				apiPublicKey: process.env.TURNKEY_API_PUBLIC_KEY as string,
				apiPrivateKey: process.env.TURNKEY_API_PRIVATE_KEY as string,
			}),
		)
		return this.client
	}

	/**
	 * A sub-organization holding one wallet holding one account.
	 *
	 * One sub-organization per account per chain is what section 2.5 asks for:
	 * the blast radius of any single compromise is one address, and the
	 * quorum on each is this server alone, which is the honest description of
	 * a custodial product.
	 */
	async provision(accountId: string, chain: Chain, network: Network): Promise<ProvisionedKey> {
		const kind = chainInfo(chain).kind
		const shape = DERIVATION[kind === "evm" ? "evm" : kind]
		if (!shape) {
			throw new CustodianUnavailable(`Turnkey has no key shape for ${chain}.`)
		}

		const response = await this.api().createSubOrganization({
			type: "ACTIVITY_TYPE_CREATE_SUB_ORGANIZATION_V8",
			timestampMs: Date.now().toString(),
			organizationId: parentOrganization(),
			parameters: {
				subOrganizationName: `rinde-${network}-${chain}-${accountId}`,
				rootQuorumThreshold: 1,
				rootUsers: [
					{
						userName: "rinde-server",
						apiKeys: [
							{
								apiKeyName: "rinde-server",
								publicKey: process.env.TURNKEY_API_PUBLIC_KEY as string,
								curveType: "API_KEY_CURVE_P256",
							},
						],
						authenticators: [],
						oauthProviders: [],
					},
				],
				wallet: {
					walletName: `rinde-${chain}-${accountId}`,
					accounts: [
						{
							curve: shape.curve as "CURVE_ED25519",
							pathFormat: "PATH_FORMAT_BIP32",
							path: shape.path,
							addressFormat: shape.addressFormat as "ADDRESS_FORMAT_XLM",
						},
					],
				},
			},
		})

		const result = response.activity.result.createSubOrganizationResultV9
		const address = result?.wallet?.addresses?.[0]
		const subOrganizationId = result?.subOrganizationId
		if (!address || !subOrganizationId) {
			throw new CustodianUnavailable(
				"Turnkey created the sub-organization but returned no address for it.",
			)
		}

		return { publicKey: address, keyRef: `${subOrganizationId}:${address}` }
	}

	/**
	 * A Stellar envelope with our signature on it.
	 *
	 * The signature is ed25519 over the transaction hash, which is what
	 * Stellar verifies, and it goes back on the envelope through the SDK so
	 * the signature hint is derived from the public key rather than guessed.
	 */
	async sign(request: SignRequest): Promise<string> {
		const { organizationId, address } = readKeyRef(request.keyRef)
		if (address !== request.publicKey) {
			throw new CustodianUnavailable("That key does not belong to that account.")
		}

		const tx = TransactionBuilder.fromXDR(
			request.xdr,
			NETWORK_PASSPHRASE[request.network],
		)

		const response = await this.api().signRawPayload({
			type: "ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2",
			timestampMs: Date.now().toString(),
			organizationId,
			parameters: {
				signWith: address,
				payload: Buffer.from(tx.hash()).toString("hex"),
				encoding: "PAYLOAD_ENCODING_HEXADECIMAL",
				/* Required for ed25519: RFC 8032 hashes inside the signature
				   algorithm, so asking for another hash is rejected. */
				hashFunction: "HASH_FUNCTION_NOT_APPLICABLE",
			},
		})

		const signed = response.activity.result.signRawPayloadResult
		if (!signed) {
			throw new CustodianUnavailable("Turnkey returned no signature.")
		}

		tx.addSignature(
			request.publicKey,
			signatureBytes(signed.r, signed.s).toString("base64"),
		)
		return tx.toXDR()
	}

	/**
	 * A signed EIP-1559 transaction, ready to broadcast.
	 *
	 * Turnkey is given the serialized unsigned transaction and told to keccak
	 * it, which is exactly what an EVM node will do to check the signature.
	 * The recovery id comes back as `v`.
	 */
	async signEvm(request: EvmSignRequest): Promise<`0x${string}`> {
		const { organizationId, address } = readKeyRef(request.keyRef)
		if (address.toLowerCase() !== request.address.toLowerCase()) {
			throw new CustodianUnavailable("That key does not belong to that address.")
		}

		const unsigned = {
			type: "eip1559",
			chainId: request.chainId,
			nonce: request.nonce,
			to: request.to as `0x${string}`,
			data: request.data,
			value: request.value,
			gas: request.gas,
			maxFeePerGas: request.maxFeePerGas,
			maxPriorityFeePerGas: request.maxPriorityFeePerGas,
		} as const

		const response = await this.api().signRawPayload({
			type: "ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2",
			timestampMs: Date.now().toString(),
			organizationId,
			parameters: {
				signWith: address,
				payload: serializeTransaction(unsigned),
				encoding: "PAYLOAD_ENCODING_HEXADECIMAL",
				hashFunction: "HASH_FUNCTION_KECCAK256",
			},
		})

		const signed = response.activity.result.signRawPayloadResult
		if (!signed) {
			throw new CustodianUnavailable("Turnkey returned no signature.")
		}

		return serializeTransaction(unsigned, {
			r: `0x${signed.r.replace(/^0x/, "").padStart(64, "0")}`,
			s: `0x${signed.s.replace(/^0x/, "").padStart(64, "0")}`,
			yParity: recoveryId(signed.v),
		})
	}
}
