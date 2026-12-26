import { pool, sql } from "../src/db.js"
import { migrate } from "../src/migrate.js"

let ready: Promise<void> | null = null

/** Brings the schema up once per process. */
export function schema() {
	ready ??= migrate(() => {})
	return ready
}

/** Empties everything a test could have written, keeping the seeded rows. */
export async function reset() {
	await schema()
	await sql(
		`truncate sessions, handles, accounts, oauth_identities, oauth_states,
		          email_verifications, rate_limits, chain_accounts, account_pins,
		          signing_grants, signing_log, email_preferences, deletion_requests,
		          contract_parties, fund_flows restart identity cascade`,
	)
}

export async function close() {
	await pool.end()
}
