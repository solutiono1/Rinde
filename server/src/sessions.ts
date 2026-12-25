import { one, sql } from "./db.js"
import { env } from "./env.js"
import { hashToken, newId, newToken } from "./lib/ids.js"

/**
 * Sessions, as SECURITY.md section 5 locks them.
 *
 * One session we issue ourselves, whichever way the person signed in. The
 * cookie is HttpOnly, Secure and SameSite=Lax. It is short lived and it
 * rotates, and every session is a row we can revoke, which is what makes
 * "sign out everywhere" a real operation rather than a wish that a token
 * expires soon.
 *
 * The cookie authenticates the app. It does not authorize signing. The PIN
 * gate on money is a separate lock (SECURITY.md section 2.3), and a stolen
 * cookie alone must not be able to move anything.
 */

export const COOKIE_NAME = "rinde_session"

/** How long a session lives without being touched. */
const LIFETIME_DAYS = 7
/** Past this age the next request gets a fresh token and the old one dies. */
const ROTATE_AFTER_HOURS = 24

export type Session = {
	id: string
	accountId: string
	expiresAt: Date
	createdAt: Date
}

type Row = {
	id: string
	account_id: string
	created_at: Date
	expires_at: Date
}

export type Meta = { userAgent?: string | null; ip?: string | null }

export async function createSession(accountId: string, meta: Meta = {}) {
	const token = newToken()
	const id = newId("ses")
	const expires = new Date(Date.now() + LIFETIME_DAYS * 86_400_000)

	await sql(
		`insert into sessions (id, account_id, token_hash, expires_at, user_agent, ip)
		 values ($1, $2, $3, $4, $5, $6)`,
		[id, accountId, hashToken(token), expires, meta.userAgent ?? null, meta.ip ?? null],
	)

	return { token, session: { id, accountId, expiresAt: expires, createdAt: new Date() } }
}

/**
 * Reads the session behind a token, or null.
 *
 * A revoked or expired row reads as null and is never resurrected. The lookup
 * is by hash, so the stored value is useless to anybody who copies it.
 */
export async function readSession(token: string | null): Promise<Session | null> {
	if (!token) return null
	const row = await one<Row>(
		`select id, account_id, created_at, expires_at
		   from sessions
		  where token_hash = $1
		    and revoked_at is null
		    and expires_at > now()`,
		[hashToken(token)],
	)
	if (!row) return null

	await sql("update sessions set last_seen_at = now() where id = $1", [row.id])
	return {
		id: row.id,
		accountId: row.account_id,
		expiresAt: row.expires_at,
		createdAt: row.created_at,
	}
}

/**
 * Hands back a fresh token when the current one is old enough, and kills the
 * old row in the same transaction. Returns null when nothing needed doing.
 */
export async function rotateIfStale(session: Session, meta: Meta = {}) {
	const age = Date.now() - session.createdAt.getTime()
	if (age < ROTATE_AFTER_HOURS * 3_600_000) return null

	const token = newToken()
	const id = newId("ses")
	const expires = new Date(Date.now() + LIFETIME_DAYS * 86_400_000)

	await sql(
		`with fresh as (
			insert into sessions (id, account_id, token_hash, expires_at, rotated_from, user_agent, ip)
			values ($1, $2, $3, $4, $5, $6, $7)
			returning id
		 )
		 update sessions set revoked_at = now() where id = $5`,
		[
			id,
			session.accountId,
			hashToken(token),
			expires,
			session.id,
			meta.userAgent ?? null,
			meta.ip ?? null,
		],
	)

	return {
		token,
		session: {
			id,
			accountId: session.accountId,
			expiresAt: expires,
			createdAt: new Date(),
		},
	}
}

/** Signs out this browser. */
export async function revokeSession(id: string) {
	await sql("update sessions set revoked_at = now() where id = $1", [id])
}

/** Signs out everywhere, UX.md section 10. */
export async function revokeAllForAccount(accountId: string) {
	const rows = await sql<{ id: string }>(
		`update sessions set revoked_at = now()
		  where account_id = $1 and revoked_at is null
		  returning id`,
		[accountId],
	)
	return rows.length
}


/**
 * The Set-Cookie header.
 *
 * Secure comes off in development only, because http://localhost would
 * otherwise never receive the cookie at all. SameSite=Lax lets the OAuth
 * redirect back from Google carry it, which Strict would not.
 */
export function sessionCookie(token: string, expiresAt: Date) {
	const parts = [
		`${COOKIE_NAME}=${token}`,
		"Path=/",
		"HttpOnly",
		/* None is what lets a front end on its own domain keep a session at
		   all. It is only safe next to the origin check in middleware.ts,
		   which refuses a state-changing request from anywhere else, and the
		   browser itself refuses None without Secure. */
		env.crossSite ? "SameSite=None" : "SameSite=Lax",
		`Expires=${expiresAt.toUTCString()}`,
	]
	if (env.secureCookie || env.production) parts.push("Secure")
	return parts.join("; ")
}

export function clearedCookie() {
	const parts = [
		`${COOKIE_NAME}=`,
		"Path=/",
		"HttpOnly",
		env.crossSite ? "SameSite=None" : "SameSite=Lax",
		"Max-Age=0",
	]
	if (env.secureCookie || env.production) parts.push("Secure")
	return parts.join("; ")
}
