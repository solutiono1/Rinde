import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
} from "node:crypto"
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk"
import { env } from "../env.js"
import { CustodianUnavailable, type Custodian, type Network, type SignRequest } from "./types.js"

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
 * NODE_ENV is production, and that refusal is not configurable.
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
		if (env.production) {
			throw new Error(
				"The local custodian will not run in production. Configure Turnkey.",
			)
		}
	}

	get configured() {
		return Boolean(process.env.CUSTODY_MASTER_KEY)
	}

	describe() {
		return "Keys are generated on this server and encrypted with a local master key. Development only, and not custody."
	}

	async provision() {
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
}
