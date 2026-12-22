import { CustodianUnavailable, type Custodian } from "./types.js"

/**
 * Turnkey. Not implemented yet, and saying so.
 *
 * SECURITY.md section 2.1 locks Turnkey as the custody backend: a
 * sub-organization per account, a keypair generated through their API, key
 * shares they hold, signatures returned over their signing API, and nothing
 * but references in our Postgres.
 *
 * What is missing is not the decision. It is two things:
 *
 *   1. Credentials. A Turnkey organization id and an API keypair, and
 *      separate organizations for testnet and mainnet (section 2.5).
 *   2. Their exact request shapes, read from their own documentation rather
 *      than recalled. Turnkey signs every request with a stamp over the body,
 *      and the activity names, parameter fields and enum values have to match
 *      theirs exactly. Writing that from memory would produce code that looks
 *      finished and fails on the first call.
 *
 * So this class exists to hold the shape and to refuse, loudly, with the
 * reason. The interface it implements is what the rest of the system talks to,
 * so filling this in changes nothing above it.
 */

export const TURNKEY_TODO = [
	"Read docs.turnkey.com for the stamp header, the activity type strings and the Stellar curve and address format enums.",
	"Create two organizations, one for testnet and one for mainnet. Never share one (SECURITY.md 2.5).",
	"Set TURNKEY_ORGANIZATION_ID, TURNKEY_API_PUBLIC_KEY and TURNKEY_API_PRIVATE_KEY.",
	"Implement provision as create-sub-organization plus create-wallet with a Stellar account.",
	"Implement sign as sign-raw-payload over the transaction hash, then attach the signature to the envelope.",
	"Implement signEvm as a secp256k1 wallet account per EVM chain plus sign-transaction, which is a different curve and a different activity from the Stellar one.",
	"Point the signing log's custodian column at it and check a real signature lands on testnet.",
] as const

export function turnkeyConfigured() {
	return Boolean(
		process.env.TURNKEY_ORGANIZATION_ID &&
			process.env.TURNKEY_API_PUBLIC_KEY &&
			process.env.TURNKEY_API_PRIVATE_KEY,
	)
}

export class TurnkeyCustodian implements Custodian {
	readonly name = "turnkey"

	get configured() {
		return false
	}

	describe() {
		return "Turnkey is the locked choice for custody and is not built yet. See src/custody/turnkey.ts."
	}

	private refuse(): never {
		throw new CustodianUnavailable(
			"Turnkey custody is not implemented yet. The local development custodian is what is running.",
		)
	}

	async provision(): Promise<never> {
		this.refuse()
	}

	async sign(): Promise<never> {
		this.refuse()
	}

	async signEvm(): Promise<never> {
		this.refuse()
	}
}
