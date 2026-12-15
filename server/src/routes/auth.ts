import { Hono } from "hono"
import type { Context } from "hono"
import { z } from "zod"
import {
	EmailTaken,
	createAccount,
	findByEmail,
	findById,
	markEmailVerified,
	setName,
} from "../accounts.js"
import { one, sql } from "../db.js"
import { env } from "../env.js"
import {
	consumeVerification,
	createVerification,
	sendVerificationEmail,
	verificationLink,
} from "../lib/email.js"
import { MIN_PASSWORD_LENGTH, verifyPassword } from "../lib/password.js"
import { take } from "../lib/rate-limit.js"
import { meta, type AppEnv } from "../middleware.js"
import {
	GoogleNotConfigured,
	GoogleRejected,
	beginSignIn,
	consumeState,
	exchangeCode,
	safeRedirect,
} from "../oauth/google.js"
import {
	clearedCookie,
	createSession,
	revokeAllForAccount,
	revokeSession,
	sessionCookie,
} from "../sessions.js"

/**
 * The two ways in.
 *
 * Both end at the same place: one session this service issued, in one cookie.
 * Nothing here authorizes moving money. That is the PIN gate, and it is a
 * separate lock on a separate request (SECURITY.md section 2.3).
 */

const credentials = z.object({
	email: z.string().trim().email("That does not look like an email address."),
	password: z
		.string()
		.min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
		.max(200),
	name: z.string().trim().max(80).optional(),
})

const login = z.object({
	email: z.string().trim().email("That does not look like an email address."),
	password: z.string().min(1).max(200),
})

/* Per address and per IP, both. One alone is half a limit: an attacker with
   many addresses walks past the first, and one behind many IPs walks past the
   second. */
const SIGNUP_PER_IP = { limit: 10, windowSeconds: 3600 }
const LOGIN_PER_EMAIL = { limit: 10, windowSeconds: 900 }
const LOGIN_PER_IP = { limit: 30, windowSeconds: 900 }

async function limited(
	c: Context<AppEnv>,
	bucket: string,
	rule: { limit: number; windowSeconds: number },
) {
	const verdict = await take(bucket, rule.limit, rule.windowSeconds)
	if (verdict.ok) return null
	return c.json(
		{
			error: "Too many tries. Wait a moment and try again.",
			retryAfterSeconds: verdict.retryAfterSeconds,
		},
		429,
	)
}

export function authRoutes() {
	const app = new Hono<AppEnv>()

	// ------------------------------------------------------------- sign up

	app.post("/signup", async (c) => {
		const body = credentials.safeParse(await c.req.json().catch(() => null))
		if (!body.success) {
			return c.json({ error: body.error.issues[0]?.message ?? "Check the form." }, 400)
		}

		const where = meta(c)
		const blocked = await limited(c, `signup:ip:${where.ip ?? "none"}`, SIGNUP_PER_IP)
		if (blocked) return blocked

		let account
		try {
			account = await createAccount({
				email: body.data.email,
				password: body.data.password,
				name: body.data.name ?? "",
			})
		} catch (error) {
			if (error instanceof EmailTaken) {
				/* Saying "already in use" tells an attacker an address is real.
				   The alternative, pretending to succeed, strands a real person
				   who simply forgot. Point at sign in and say nothing else. */
				return c.json(
					{ error: "That address cannot be used to sign up. Try signing in." },
					409,
				)
			}
			throw error
		}

		const token = await createVerification(account.id, account.email)
		await sendVerificationEmail(account.email, verificationLink(token))

		const { token: sessionToken, session } = await createSession(account.id, where)
		c.header("Set-Cookie", sessionCookie(sessionToken, session.expiresAt))
		return c.json({ account }, 201)
	})

	// --------------------------------------------------------------- log in

	app.post("/login", async (c) => {
		const body = login.safeParse(await c.req.json().catch(() => null))
		if (!body.success) {
			return c.json({ error: "Check your email and password." }, 400)
		}

		const where = meta(c)
		const email = body.data.email.toLowerCase()
		const blocked =
			(await limited(c, `login:email:${email}`, LOGIN_PER_EMAIL)) ??
			(await limited(c, `login:ip:${where.ip ?? "none"}`, LOGIN_PER_IP))
		if (blocked) return blocked

		const found = await findByEmail(email)
		/* verifyPassword hashes anyway when there is no hash, so an address that
		   does not exist costs the same as one that does. */
		const ok = await verifyPassword(body.data.password, found?.passwordHash ?? null)
		if (!found || !ok) {
			return c.json({ error: "That email and password do not match." }, 401)
		}

		const { token, session } = await createSession(found.account.id, where)
		c.header("Set-Cookie", sessionCookie(token, session.expiresAt))
		return c.json({ account: found.account })
	})

	// -------------------------------------------------------------- log out

	app.post("/logout", async (c) => {
		const session = c.get("session")
		if (session) await revokeSession(session.id)
		c.header("Set-Cookie", clearedCookie())
		return c.json({ ok: true })
	})

	/** UX.md section 10: sign out everywhere, including this browser. */
	app.post("/logout-all", async (c) => {
		const session = c.get("session")
		if (!session) return c.json({ error: "Sign in first." }, 401)
		const count = await revokeAllForAccount(session.accountId)
		c.header("Set-Cookie", clearedCookie())
		return c.json({ ok: true, signedOut: count })
	})

	// -------------------------------------------------- email verification

	app.post("/verify", async (c) => {
		const body = z
			.object({ token: z.string().min(1) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "That link is not valid." }, 400)

		const verified = await consumeVerification(body.data.token)
		if (!verified) {
			return c.json({ error: "That link has expired or was already used." }, 400)
		}
		await markEmailVerified(verified.accountId)
		return c.json({ ok: true })
	})

	// --------------------------------------------------------------- Google

	app.get("/google", async (c) => {
		try {
			const url = await beginSignIn(c.req.query("redirect") ?? "/home")
			return c.redirect(url, 302)
		} catch (error) {
			if (error instanceof GoogleNotConfigured) {
				return c.json({ error: error.message }, 503)
			}
			throw error
		}
	})

	/**
	 * Google sends the person back here.
	 *
	 * This is a browser navigation, not a fetch, so every outcome is a redirect
	 * back to the app. Failures carry a short reason in the query string, never
	 * the code, the state or anything else from Google.
	 */
	app.get("/google/callback", async (c) => {
		const fail = (reason: string) =>
			c.redirect(`${env.appOrigin}/login?error=${reason}`, 302)

		if (c.req.query("error")) return fail("google_cancelled")

		const code = c.req.query("code")
		const state = c.req.query("state")
		if (!code || !state) return fail("google_incomplete")

		const pending = await consumeState(state)
		if (!pending) return fail("google_expired")

		let profile
		try {
			profile = await exchangeCode(code, pending.code_verifier)
		} catch (error) {
			if (error instanceof GoogleNotConfigured) return fail("google_unavailable")
			if (error instanceof GoogleRejected) return fail("google_rejected")
			throw error
		}

		const account = await linkOrCreate(profile)
		const { token, session } = await createSession(account.id, meta(c))
		c.header("Set-Cookie", sessionCookie(token, session.expiresAt))
		return c.redirect(`${env.appOrigin}${safeRedirect(pending.redirect_to)}`, 302)
	})

	return app
}

/**
 * Finds the account behind a Google profile, or makes one.
 *
 * Three cases, in order. Already linked: use it. Same address, signed up with
 * a password: link Google to that account rather than creating a second one,
 * because Google has verified the address and it is the same person. Neither:
 * a new account, already verified.
 */
export async function linkOrCreate(profile: {
	subject: string
	email: string
	name: string
}) {
	const linked = await one<{ account_id: string }>(
		"select account_id from oauth_identities where provider = 'google' and subject = $1",
		[profile.subject],
	)
	if (linked) {
		const account = await findById(linked.account_id)
		if (account) return account
	}

	const byEmail = await findByEmail(profile.email)
	if (byEmail) {
		await sql(
			`insert into oauth_identities (provider, subject, account_id, email)
			 values ('google', $1, $2, $3)
			 on conflict (provider, subject) do nothing`,
			[profile.subject, byEmail.account.id, profile.email],
		)
		if (!byEmail.account.emailVerifiedAt) {
			await markEmailVerified(byEmail.account.id)
		}
		if (!byEmail.account.name && profile.name) {
			await setName(byEmail.account.id, profile.name)
		}
		return byEmail.account
	}

	const account = await createAccount({
		email: profile.email,
		name: profile.name,
		emailVerified: true,
	})
	await sql(
		`insert into oauth_identities (provider, subject, account_id, email)
		 values ('google', $1, $2, $3)`,
		[profile.subject, account.id, profile.email],
	)
	return account
}
