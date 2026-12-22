import { one, sql } from "./db.js"
import { hashToken, newId, newToken } from "./lib/ids.js"

/**
 * What somebody agreed to, and what mail they want.
 *
 * Consent is a fact with a date on it, not a flag: "they accepted" is not an
 * answer to "which version, and when". The version string changes whenever
 * the terms or the privacy page changes, so an old acceptance is visibly old
 * rather than quietly standing in for a new one.
 */

/** Bumped whenever /terms, /privacy or /cookies changes in a way that matters. */
export const TERMS_VERSION = "2026-12-17"

export async function recordConsent(accountId: string, now = new Date()) {
	await sql(
		`update accounts
		    set terms_accepted_at = $2, terms_version = $3, age_confirmed_at = $2
		  where id = $1`,
		[accountId, now, TERMS_VERSION],
	)
}

export type Consent = {
	acceptedAt: string | null
	version: string | null
	ageConfirmedAt: string | null
	current: boolean
}

export async function consentFor(accountId: string): Promise<Consent> {
	const row = await one<{
		terms_accepted_at: Date | null
		terms_version: string | null
		age_confirmed_at: Date | null
	}>(
		`select terms_accepted_at, terms_version, age_confirmed_at
		   from accounts where id = $1`,
		[accountId],
	)
	return {
		acceptedAt: row?.terms_accepted_at?.toISOString() ?? null,
		version: row?.terms_version ?? null,
		ageConfirmedAt: row?.age_confirmed_at?.toISOString() ?? null,
		current: row?.terms_version === TERMS_VERSION,
	}
}

/* ------------------------------------------------------------------- mail */

export type MailPreference = { news: boolean; token: string | null }

/**
 * Makes the row if it is not there, and hands back the one-click token.
 *
 * The token is returned only here, at the moment a mail is being built, and
 * only its hash is stored. A link in somebody's inbox is a credential: it
 * unsubscribes them and does nothing else.
 */
export async function mailToken(accountId: string): Promise<string> {
	const token = newToken()
	await sql(
		`insert into email_preferences (account_id, unsubscribe_token_hash)
		 values ($1, $2)
		 on conflict (account_id) do update set unsubscribe_token_hash = $2, updated_at = now()`,
		[accountId, hashToken(token)],
	)
	return token
}

export async function wantsNews(accountId: string): Promise<boolean> {
	const row = await one<{ news: boolean }>(
		"select news from email_preferences where account_id = $1",
		[accountId],
	)
	/* Off unless somebody said yes. A missing row is not consent. */
	return row?.news ?? false
}

export async function setNews(accountId: string, news: boolean): Promise<void> {
	const token = newToken()
	await sql(
		`insert into email_preferences (account_id, news, unsubscribe_token_hash)
		 values ($1, $2, $3)
		 on conflict (account_id) do update set news = $2, updated_at = now()`,
		[accountId, news, hashToken(token)],
	)
}

/** One click, from the link. Turns mail off and says whose it was. */
export async function unsubscribeBy(token: string): Promise<string | null> {
	const row = await one<{ account_id: string }>(
		`update email_preferences
		    set news = false, updated_at = now()
		  where unsubscribe_token_hash = $1
		  returning account_id`,
		[hashToken(token)],
	)
	return row?.account_id ?? null
}

/* --------------------------------------------------------------- deletion */

export async function noteDeletion(
	accountRef: string,
	outcome: "asked" | "done" | "refused",
	detail: string,
): Promise<void> {
	await sql(
		`insert into deletion_requests (id, account_ref, outcome, detail, done_at)
		 values ($1, $2, $3, $4, $5)`,
		[newId("del"), accountRef, outcome, detail, outcome === "asked" ? null : new Date()],
	)
}
