import { createHash, randomBytes } from "node:crypto"
import { one, sql } from "../db.js"
import { env } from "../env.js"
import { hashToken } from "../lib/ids.js"

/**
 * Google sign-in, the standard authorization code flow with PKCE.
 *
 * SECURITY.md section 5 point 3: Google's own cookies mean nothing to us. All
 * this flow produces is proof of which Google account the person holds. What
 * they get back from us is the same session every other path issues.
 *
 * PKCE is not strictly required for a confidential client that keeps its
 * secret on a server, which this is. It costs one hash and it closes the
 * authorization code interception case, so it is here anyway.
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const TOKEN_URL = "https://oauth2.googleapis.com/token"
const STATE_LIFETIME_MINUTES = 10

export class GoogleNotConfigured extends Error {
	constructor() {
		super("Google sign-in is not configured on this deployment.")
	}
}

export class GoogleRejected extends Error {}

export function redirectUri() {
	return `${env.apiOrigin}/v1/auth/google/callback`
}

function base64url(input: Buffer) {
	return input.toString("base64url")
}

/**
 * Starts a sign-in.
 *
 * The state and the PKCE verifier are one row, stored hashed and single use.
 * A callback carrying a state we never issued is somebody else's redirect and
 * gets refused, which is the whole job of the parameter.
 */
export async function beginSignIn(redirectTo = "/home", consented = false) {
	if (!env.google) throw new GoogleNotConfigured()

	const state = base64url(randomBytes(32))
	const codeVerifier = base64url(randomBytes(32))
	const challenge = base64url(createHash("sha256").update(codeVerifier).digest())

	await sql(
		`insert into oauth_states (state_hash, code_verifier, redirect_to, consented, expires_at)
		 values ($1, $2, $3, $4, now() + interval '${STATE_LIFETIME_MINUTES} minutes')`,
		[hashToken(state), codeVerifier, safeRedirect(redirectTo), consented],
	)

	const url = new URL(AUTH_URL)
	url.searchParams.set("client_id", env.google.clientId)
	url.searchParams.set("redirect_uri", redirectUri())
	url.searchParams.set("response_type", "code")
	url.searchParams.set("scope", "openid email profile")
	url.searchParams.set("state", state)
	url.searchParams.set("code_challenge", challenge)
	url.searchParams.set("code_challenge_method", "S256")
	/* select_account rather than none, so a shared machine does not sign the
	   last person back in without asking. */
	url.searchParams.set("prompt", "select_account")

	return url.toString()
}

/**
 * Only ever send people to a path on our own app.
 *
 * A redirect parameter that accepts a full URL is an open redirect, and an
 * open redirect next to a sign-in is a phishing page with our domain on it.
 */
export function safeRedirect(value: string) {
	if (!value.startsWith("/") || value.startsWith("//")) return "/home"
	return value
}

export async function consumeState(state: string) {
	const row = await one<{ code_verifier: string; redirect_to: string; consented: boolean }>(
		`update oauth_states
		    set consumed_at = now()
		  where state_hash = $1
		    and consumed_at is null
		    and expires_at > now()
		  returning code_verifier, redirect_to, consented`,
		[hashToken(state)],
	)
	return row
}

export type GoogleProfile = {
	subject: string
	email: string
	emailVerified: boolean
	name: string
}

/**
 * Trades the code for an ID token and reads the person out of it.
 *
 * The ID token comes straight back from Google's token endpoint over TLS, so
 * its signature is not re-checked here: Google's own documentation says a
 * token received directly from that endpoint can be trusted without it. The
 * claims that still have to be checked are checked, because they are what the
 * token is actually asserting.
 */
export async function exchangeCode(code: string, codeVerifier: string) {
	if (!env.google) throw new GoogleNotConfigured()

	const res = await fetch(TOKEN_URL, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			code,
			client_id: env.google.clientId,
			client_secret: env.google.clientSecret,
			redirect_uri: redirectUri(),
			grant_type: "authorization_code",
			code_verifier: codeVerifier,
		}),
	})

	if (!res.ok) {
		throw new GoogleRejected(`Google refused the code (${res.status}).`)
	}

	const body = (await res.json()) as { id_token?: string }
	if (!body.id_token) throw new GoogleRejected("Google returned no ID token.")
	return readIdToken(body.id_token)
}

/** Claim checks. Exported so a test can run them without the network. */
export function readIdToken(idToken: string): GoogleProfile {
	const parts = idToken.split(".")
	if (parts.length !== 3 || !parts[1]) {
		throw new GoogleRejected("Google returned a malformed ID token.")
	}

	let claims: Record<string, unknown>
	try {
		claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))
	} catch {
		throw new GoogleRejected("Google returned a malformed ID token.")
	}

	const issuer = String(claims.iss ?? "")
	if (issuer !== "accounts.google.com" && issuer !== "https://accounts.google.com") {
		throw new GoogleRejected("That token was not issued by Google.")
	}
	if (!env.google || claims.aud !== env.google.clientId) {
		throw new GoogleRejected("That token was issued for a different app.")
	}
	const exp = Number(claims.exp ?? 0)
	if (!exp || exp * 1000 <= Date.now()) {
		throw new GoogleRejected("That token has expired.")
	}

	const subject = String(claims.sub ?? "")
	const email = String(claims.email ?? "").toLowerCase()
	if (!subject || !email) {
		throw new GoogleRejected("Google did not tell us who signed in.")
	}
	/* An unverified Google address is not proof of an address. Accepting one
	   would let somebody claim an account that belongs to a real inbox. */
	if (claims.email_verified !== true && claims.email_verified !== "true") {
		throw new GoogleRejected("That Google address is not verified.")
	}

	return {
		subject,
		email,
		emailVerified: true,
		name: String(claims.name ?? ""),
	}
}

/** Rows from attempts nobody finished. */
export async function sweepStates() {
	await sql("delete from oauth_states where expires_at < now() - interval '1 day'")
}
