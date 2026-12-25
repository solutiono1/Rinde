import {
	createCipheriv,
	createDecipheriv,
	createHash,
	generateKeyPairSync,
	randomBytes,
} from "node:crypto"
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk"
import bs58 from "bs58"
import { privateKeyToAccount } from "viem/accounts"
import { chainInfo } from "../chains.js"
import { env } from "../env.js"
import {
	CustodianUnavailable,
	type Chain,
	type Custodian,
	type EvmSignRequest,
	type Network,
	type SignRequest,
} from "./types.js"

/**
 * The development custodian. Envelope encryption, on this machine.
 *
 * SECURITY.md section 2.2 keeps envelope encryption as the documented
 * fallback, and says exactly why it is the fallback: whoever can call unwrap
 * and sign with valid credentials can move funds. That is a single point of
 * failure Turnkey's model does not have.
 *
 * This is that fallback with the master key on the same box, which is weaker
 * still. It exists so the testnet build has real Stellar addresses and real
 * signatures today, and for no other reason. It refuses to start when
 * the network is mainnet, and that refusal is not configurable.
 *
 * The keys are real ed25519 Stellar keys and the signatures are real. What is
 * not real is the custody.
 */

const ALGORITHM = "aes-256-gcm"

function masterKey() {
	const raw = process.env.CUSTODY_MASTER_KEY
	if (!raw) {
		throw new CustodianUnavailable(
			"CUSTODY_MASTER_KEY is not set, so no key can be wrapped or unwrapped.",
		)
	}
	/* Any passphrase, hashed to the 32 bytes AES-256 wants. The strength is
	   whatever the passphrase has, which is the honest reading of it. */
	return createHash("sha256").update(raw).digest()
}

/** iv.tag.ciphertext, all hex. One string, so one column holds it. */
function wrap(secret: string) {
	const iv = randomBytes(12)
	const cipher = createCipheriv(ALGORITHM, masterKey(), iv)
	const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()])
	return [iv.toString("hex"), cipher.getAuthTag().toString("hex"), body.toString("hex")].join(
		".",
	)
}

function unwrap(wrapped: string) {
	const [ivHex, tagHex, bodyHex] = wrapped.split(".")
	if (!ivHex || !tagHex || !bodyHex) {
		throw new CustodianUnavailable("That key reference is not readable.")
	}
	const decipher = createDecipheriv(ALGORITHM, masterKey(), Buffer.from(ivHex, "hex"))
	decipher.setAuthTag(Buffer.from(tagHex, "hex"))
	/* GCM authenticates as it decrypts, so a tampered ciphertext throws here
	   rather than handing back a silently wrong key. */
	return Buffer.concat([
		decipher.update(Buffer.from(bodyHex, "hex")),
		decipher.final(),
	]).toString("utf8")
}

export const NETWORK_PASSPHRASE: Record<Network, string> = {
	testnet: Networks.TESTNET,
	mainnet: Networks.PUBLIC,
}

export class LocalCustodian implements Custodian {
	readonly name = "local-dev"

	constructor() {
		if (env.network === "mainnet") {
			throw new Error(
				"The local custodian will not run on mainnet. Configure Turnkey.",
			)
		}
	}

	get configured() {
		return Boolean(process.env.CUSTODY_MASTER_KEY)
	}

	describe() {
		return "Keys are generated on this server and encrypted with a local master key. Development only, and not custody."
	}

	/**
	 * A key on whichever chain was asked for.
	 *
	 * Three key shapes, because the chains do not agree: Stellar and Solana
	 * are ed25519 with different address encodings, and the EVM chains are
	 * secp256k1 with a keccak address. All three are real keys with real
	 * addresses, generated here and wrapped the same way.
	 *
	 * The three EVM chains share a shape but not a key. One key per chain per
	 * account, so a compromise of one door is a compromise of one door, and so
	 * the `chain_accounts` primary key means what it says.
	 */
	async provision(_accountId: string, chain: Chain = "stellar") {
		const kind = chainInfo(chain).kind

		if (kind === "evm") {
			const secret = `0x${randomBytes(32).toString("hex")}` as const
			return {
				publicKey: privateKeyToAccount(secret).address,
				keyRef: wrap(secret),
			}
		}

		if (kind === "solana") {
			const { publicKey, privateKey } = generateKeyPairSync("ed25519")
			/* The raw 32 bytes sit at the end of the DER encoding in both
			   cases, which is how Solana's own tooling reads them. */
			const raw = publicKey.export({ type: "spki", format: "der" }).subarray(-32)
			const seed = privateKey.export({ type: "pkcs8", format: "der" }).subarray(-32)
			return {
				publicKey: bs58.encode(raw),
				keyRef: wrap(seed.toString("hex")),
			}
		}

		const keypair = Keypair.random()
		return { publicKey: keypair.publicKey(), keyRef: wrap(keypair.secret()) }
	}

	async sign(request: SignRequest) {
		const keypair = Keypair.fromSecret(unwrap(request.keyRef))
		if (keypair.publicKey() !== request.publicKey) {
			/* The row and the wrapped key disagree. Refuse rather than sign
			   with whatever came out of the envelope. */
			throw new CustodianUnavailable("That key does not belong to that account.")
		}
		const tx = TransactionBuilder.fromXDR(
			request.xdr,
			NETWORK_PASSPHRASE[request.network],
		)
		tx.sign(keypair)
		return tx.toXDR()
	}

	/**
	 * An EIP-1559 transaction, signed.
	 *
	 * The same address check as the Stellar path, for the same reason: the row
	 * says which address this key is, and if the envelope disagrees then one of
	 * the two is wrong and signing either way would be the bug.
	 */
	async signEvm(request: EvmSignRequest) {
		const secret = unwrap(request.keyRef)
		if (!secret.startsWith("0x")) {
			throw new CustodianUnavailable("That key is not an EVM key.")
		}
		const signer = privateKeyToAccount(secret as `0x${string}`)
		if (signer.address.toLowerCase() !== request.address.toLowerCase()) {
			throw new CustodianUnavailable("That key does not belong to that address.")
		}
		return signer.signTransaction({
			type: "eip1559",
			chainId: request.chainId,
			nonce: request.nonce,
			to: request.to as `0x${string}`,
			data: request.data,
			value: request.value,
			gas: request.gas,
			maxFeePerGas: request.maxFeePerGas,
			maxPriorityFeePerGas: request.maxPriorityFeePerGas,
		})
	}
}
