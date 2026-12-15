import { one, sql } from "../db.js"
import { env } from "../env.js"
import { hashToken, newToken } from "./ids.js"

/**
 * Email verification.
 *
 * SECURITY.md section 5 asks for verification on signup. The token goes in a
 * link; we keep only its hash, the same as for sessions, so this table is
 * worth nothing to anyone who reads it.
 *
 * Sending needs a provider. Without RESEND_API_KEY the link is logged instead,
 * which is what a developer needs and what a deployment must never rely on.
 * It is not quietly swallowed and it is never returned in a response.
 */

const LIFETIME_HOURS = 24

export async function createVerification(accountId: string, email: string) {
	const token = newToken()
	await sql(
		`insert into email_verifications (token_hash, account_id, email, expires_at)
		 values ($1, $2, $3, now() + interval '${LIFETIME_HOURS} hours')`,
		[hashToken(token), accountId, email],
	)
	return token
}

export type Verified = { accountId: string; email: string }

/**
 * Spends a token, once.
 *
 * The update is the check: a token already consumed or past its time matches
 * no row, so a replayed link verifies nothing.
 */
export async function consumeVerification(token: string): Promise<Verified | null> {
	const row = await one<{ account_id: string; email: string }>(
		`update email_verifications
		    set consumed_at = now()
		  where token_hash = $1
		    and consumed_at is null
		    and expires_at > now()
		  returning account_id, email`,
		[hashToken(token)],
	)
	return row ? { accountId: row.account_id, email: row.email } : null
}

export function verificationLink(token: string) {
	return `${env.appOrigin}/verify?token=${token}`
}

/**
 * Sends the link, or says plainly that it did not.
 *
 * Returns how it went so a caller can log it. It never throws into the signup
 * path: an account that exists but whose email did not go out is recoverable,
 * a signup that failed after the row was written is not.
 */
export async function sendVerificationEmail(email: string, link: string) {
	if (!env.resendApiKey) {
		console.log(`[email] no provider configured. Verify ${email} at ${link}`)
		return { sent: false, reason: "no provider configured" as const }
	}

	try {
		const res = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${env.resendApiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: env.emailFrom,
				to: email,
				subject: "Confirm your email",
				text: [
					"Confirm your email to finish setting up Rinde.",
					"",
					link,
					"",
					"The link works for 24 hours. If you did not sign up, ignore this.",
				].join("\n"),
			}),
		})
		if (!res.ok) {
			console.error(`[email] provider said ${res.status}`)
			return { sent: false, reason: `provider returned ${res.status}` }
		}
		return { sent: true, reason: null }
	} catch (error) {
		console.error("[email] send failed", error)
		return { sent: false, reason: "send failed" }
	}
}
