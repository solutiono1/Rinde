import { one, sql } from "./db.js"
import { custodian } from "./custody/index.js"
import type { Chain, Network } from "./custody/types.js"
import { newId } from "./lib/ids.js"
import { fundOnTestnet } from "./stellar.js"

/**
 * The address an account owns on a chain, and the record of what signed.
 *
 * What is stored is a public key and a reference. Never key material, when the
 * custodian is the one SECURITY.md section 2.1 locks in. The local development
 * custodian does store a wrapped secret in `key_ref`, and refuses to run
 * anywhere but development for exactly that reason.
 */

export type ChainAccount = {
	accountId: string
	chain: Chain
	network: Network
	publicKey: string
	custodian: string
	keyRef: string
	fundedAt: Date | null
}

type Row = {
	account_id: string
	chain: string
	network: string
	public_key: string
	custodian: string
	key_ref: string
	funded_at: Date | null
}

function toAccount(row: Row): ChainAccount {
	return {
		accountId: row.account_id,
		chain: row.chain as Chain,
		network: row.network as Network,
		publicKey: row.public_key,
		custodian: row.custodian,
		keyRef: row.key_ref,
		fundedAt: row.funded_at,
	}
}

export async function findChainAccount(
	accountId: string,
	chain: Chain,
	network: Network,
) {
	const row = await one<Row>(
		`select account_id, chain, network, public_key, custodian, key_ref, funded_at
		 from chain_accounts
		 where account_id = $1 and chain = $2 and network = $3`,
		[accountId, chain, network],
	)
	return row ? toAccount(row) : null
}

/**
 * Whose Rinde account an address belongs to, if it belongs to one at all.
 *
 * Needed because a payment in anything but the native asset only reaches an
 * address that has opened a trustline to it, and Rinde holds the keys to its
 * own accounts. For those it can open the trustline rather than refusing a
 * payment between two of its own people. For any other address it cannot, and
 * the refusal stands.
 */
export async function chainAccountAt(publicKey: string, network: Network) {
	const row = await one<Row>(
		`select account_id, chain, network, public_key, custodian, key_ref, funded_at
		 from chain_accounts
		 where public_key = $1 and network = $2`,
		[publicKey, network],
	)
	return row ? toAccount(row) : null
}

/**
 * The address for this account, made once.
 *
 * Idempotent on purpose. Two tabs opening the dashboard at the same moment
 * both land here, and the primary key decides which key is kept. The loser's
 * key is thrown away rather than written, so an account never ends up with two
 * addresses on one network.
 *
 * Funding is separate and deliberately not fatal. An account that exists in
 * our table but not yet on Stellar is a normal state: nothing can be sent from
 * it until it is funded, and `GET /v1/custody/account` reports that honestly
 * rather than pretending.
 */
export async function provisionChainAccount(
	accountId: string,
	chain: Chain,
	network: Network,
): Promise<ChainAccount> {
	const existing = await findChainAccount(accountId, chain, network)
	if (existing) return existing

	const keeper = custodian()
	const provisioned = await keeper.provision(accountId, chain, network)

	const row = await one<Row>(
		`insert into chain_accounts (account_id, chain, network, public_key, custodian, key_ref)
		 values ($1, $2, $3, $4, $5, $6)
		 on conflict (account_id, chain, network) do nothing
		 returning account_id, chain, network, public_key, custodian, key_ref, funded_at`,
		[accountId, chain, network, provisioned.publicKey, keeper.name, provisioned.keyRef],
	)

	if (!row) {
		/* Somebody else inserted between the check and the insert. Their key is
		   the one that counts. */
		const settled = await findChainAccount(accountId, chain, network)
		if (!settled) throw new Error("Could not read back the chain account.")
		return settled
	}

	return toAccount(row)
}

/**
 * Puts the testnet starting balance on an address.
 *
 * Returns whether it is funded now, not whether this call is what funded it.
 */
export async function ensureFunded(account: ChainAccount) {
	if (account.fundedAt) return true
	if (account.network !== "testnet") return false

	try {
		await fundOnTestnet(account.publicKey)
	} catch {
		return false
	}

	await one(
		`update chain_accounts set funded_at = now()
		 where account_id = $1 and chain = $2 and network = $3 and funded_at is null
		 returning account_id`,
		[account.accountId, account.chain, account.network],
	)
	return true
}

export type SigningOutcome = "sent" | "signed" | "refused" | "failed"

/**
 * One line per attempt to sign, successful or not.
 *
 * Not the payload and not the signature. What this answers is whether anything
 * signed that nobody asked for, which is the only question worth being able to
 * answer after the fact.
 *
 * "sent" is written before a signed transaction goes to the network and is
 * never the last word on one: it is there so that a server which dies mid
 * payment still leaves the hash of what it had already signed. Without it the
 * crash is silent and the debt it drew is a surprise. The outcome that
 * follows it, on the same hash, says what became of it.
 */
export async function logSigning(entry: {
	accountId: string
	chain: Chain
	network: Network
	action: string
	custodian: string
	outcome: SigningOutcome
	detail?: string | null
	ip?: string | null
	userAgent?: string | null
}) {
	await one(
		`insert into signing_log
		   (id, account_id, chain, network, action, custodian, outcome, detail, ip, user_agent)
		 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		 returning id`,
		[
			newId("sig"),
			entry.accountId,
			entry.chain,
			entry.network,
			entry.action,
			entry.custodian,
			entry.outcome,
			entry.detail ?? null,
			entry.ip ?? null,
			entry.userAgent ?? null,
		],
	)
}

export type LogEntry = {
	id: string
	action: string
	outcome: SigningOutcome
	detail: string | null
	createdAt: Date
}

export async function recentSigningLog(accountId: string, limit = 20) {
	const rows = await sql<{
		id: string
		action: string
		outcome: string
		detail: string | null
		created_at: Date
	}>(
		`select id, action, outcome, detail, created_at
		 from signing_log where account_id = $1
		 order by created_at desc limit $2`,
		[accountId, limit],
	)
	return rows.map(
		(row): LogEntry => ({
			id: row.id,
			action: row.action,
			outcome: row.outcome as SigningOutcome,
			detail: row.detail,
			createdAt: row.created_at,
		}),
	)
}
