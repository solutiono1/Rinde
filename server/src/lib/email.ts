import { mailToken } from "../consent.js"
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
 * What kind of mail this is.
 *
 * "account" is mail somebody cannot opt out of without losing the thing they
 * asked for: confirming an address, a security notice. "news" is everything
 * else, and everything else needs a way out of it. One function sends, and it
 * refuses a news mail that has nobody to unsubscribe, so there is no path
 * that reaches an inbox without a way back out.
 */
export type MailKind = "account" | "news"

/**
 * Points at the API, not the app.
 *
 * A link in an inbox has to work on its own, with no script and no session.
 * The API answers it with a plain page, so an old mail client, a preview
 * fetcher and a person all get the same result.
 */
export function unsubscribeLink(token: string) {
	return `${env.apiOrigin}/email/unsubscribe?token=${token}`
}

/**
 * The footer every mail carries.
 *
 * Who sent it, why it arrived, and for anything that is not about your own
 * account, how to stop it. A mail with no way out is the thing the rules were
 * written about, so the way out is built into the only function that sends.
 */
function footer(kind: MailKind, link: string | null) {
	const lines = [
		"",
		"--",
		"Rinde, a Stellar testnet prototype.",
		"github.com/solutiono1/rinde",
	]
	if (kind === "account") {
		lines.push("You got this because somebody used this address to sign up for Rinde.")
	} else if (link) {
		lines.push("You got this because you asked for Rinde news.", `Stop them: ${link}`)
	}
	return lines.join("\n")
}

type Mail = {
	to: string
	subject: string
	text: string
	kind: MailKind
	/** Required for news. The account whose link goes in the footer. */
	accountId?: string
}

/**
 * Sends one mail, or says plainly that it did not.
 *
 * Returns how it went so a caller can log it. It never throws into the signup
 * path: an account that exists but whose email did not go out is recoverable,
 * a signup that failed after the row was written is not.
 */
export async function post(mail: Mail) {
	let link: string | null = null
	if (mail.kind === "news") {
		if (!mail.accountId) {
			/* Refusing to send is the safe failure. A news mail with no way
			   out should never leave the building. */
			console.error("[email] news with no account to unsubscribe. Not sent.")
			return { sent: false, reason: "no unsubscribe link" as const }
		}
		link = unsubscribeLink(await mailToken(mail.accountId))
	}

	const body = `${mail.text}\n${footer(mail.kind, link)}`

	if (!env.resendApiKey) {
		/* In development the printed body is the point: the verification link
		   is how you get in without a mail provider. In production that same
		   line hands anybody who can read the logs a working link to somebody
		   else's account, so only the fact of it is recorded. */
		if (env.production) {
			console.error(
				`[email] no provider configured, so a ${mail.kind} mail was not sent.`,
			)
		} else {
			console.log(`[email] no provider configured. ${mail.subject} for ${mail.to}:\n${body}`)
		}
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
				to: mail.to,
				subject: mail.subject,
				text: body,
				/* The header is what a mail client reads to put an unsubscribe
				   button next to the sender, and what one-click compliance
				   actually means. */
				...(link
					? {
							headers: {
								"List-Unsubscribe": `<${link}>`,
								"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
							},
						}
					: {}),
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

export async function sendVerificationEmail(email: string, link: string) {
	return post({
		to: email,
		kind: "account",
		subject: "Confirm your email",
		text: [
			"Confirm your email to finish setting up Rinde.",
			"",
			link,
			"",
			"The link works for 24 hours. If you did not sign up, ignore this.",
		].join("\n"),
	})
}
