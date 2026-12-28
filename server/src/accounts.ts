import { one, sql } from "./db.js"
import { newId } from "./lib/ids.js"
import { hashPassword } from "./lib/password.js"

/**
 * Accounts.
 *
 * An account is identity and nothing else: who you are, how you sign in, and
 * the handle people pay. No balance, no key, no address. Money lives on chain
 * and keys live with the custodian (SECURITY.md section 2.1), and keeping that
 * line visible in the schema is how it stays true.
 */

export type Account = {
	id: string
	email: string
	name: string
	emailVerifiedAt: Date | null
	hasPassword: boolean
	createdAt: Date
	/** The currency balances are read in. Null means never chosen. */
	displayCurrency: string | null
}

type Row = {
	id: string
	email: string
	name: string
	email_verified_at: Date | null
	password_hash: string | null
	display_currency: string | null
	created_at: Date
}

function toAccount(row: Row): Account {
	return {
		id: row.id,
		email: row.email,
		name: row.name,
		emailVerifiedAt: row.email_verified_at,
		hasPassword: row.password_hash !== null,
		createdAt: row.created_at,
		displayCurrency: row.display_currency,
	}
}

const COLUMNS =
	"id, email, name, email_verified_at, password_hash, created_at, display_currency"

/**
 * Remembers the currency somebody reads their balance in.
 *
 * The column is checked for three lowercase letters, and the caller has
 * already checked it against the list the price source carries, so a
 * currency that cannot be priced never reaches here.
 */
export async function setDisplayCurrency(id: string, currency: string) {
	await one(
		"update accounts set display_currency = $2, updated_at = now() where id = $1 returning id",
		[id, currency],
	)
}

export class EmailTaken extends Error {
	constructor() {
		super("An account with that email already exists.")
	}
}

export async function createAccount(input: {
	email: string
	password?: string | null
	name?: string
	emailVerified?: boolean
}): Promise<Account> {
	const email = input.email.trim()
	const passwordHash = input.password ? await hashPassword(input.password) : null

	try {
		const row = await one<Row>(
			`insert into accounts (id, email, password_hash, name, email_verified_at)
			 values ($1, $2, $3, $4, $5)
			 returning ${COLUMNS}`,
			[
				newId("acc"),
				email,
				passwordHash,
				input.name ?? "",
				input.emailVerified ? new Date() : null,
			],
		)
		return toAccount(row as Row)
	} catch (error) {
		/* 23505 is unique_violation. The index is on lower(email), so this is
		   the only place that decides an address is already in use. */
		if ((error as { code?: string }).code === "23505") throw new EmailTaken()
		throw error
	}
}

export async function findByEmail(email: string) {
	const row = await one<Row>(
		`select ${COLUMNS} from accounts where lower(email) = lower($1)`,
		[email.trim()],
	)
	return row ? { account: toAccount(row), passwordHash: row.password_hash } : null
}

export async function findById(id: string) {
	const row = await one<Row>(`select ${COLUMNS} from accounts where id = $1`, [id])
	return row ? toAccount(row) : null
}

export async function setName(id: string, name: string) {
	await sql("update accounts set name = $2, updated_at = now() where id = $1", [
		id,
		name,
	])
}

/**
 * Retires an account's password.
 *
 * Used when somebody proves, through Google, that the address on an account
 * is theirs and the account had never proved it. Whoever set that password
 * was never shown to own the address, so the password cannot stay: the owner
 * signs in with Google and may set a new one.
 */
export async function clearPassword(id: string) {
	await sql(
		"update accounts set password_hash = null, updated_at = now() where id = $1",
		[id],
	)
}

export async function markEmailVerified(id: string) {
	await sql(
		"update accounts set email_verified_at = now(), updated_at = now() where id = $1",
		[id],
	)
}
