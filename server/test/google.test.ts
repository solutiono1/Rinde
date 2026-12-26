import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { sql } from "../src/db.js"
import { close, reset } from "./db.js"

/**
 * Google sign-in, without Google.
 *
 * The network call is one function, `exchangeCode`. Everything that decides
 * whether a sign-in is real happens before or after it: the state we issued,
 * the claims in the token, and which account the profile belongs to. Those are
 * what these tests exercise.
 */

const CLIENT_ID = "test-client-id.apps.googleusercontent.com"

beforeEach(reset)
afterAll(close)

/** A module graph that believes Google is configured. */
async function withGoogle() {
	vi.resetModules()
	process.env.GOOGLE_CLIENT_ID = CLIENT_ID
	process.env.GOOGLE_CLIENT_SECRET = "test-secret"
	return import("../src/oauth/google.js")
}

function idToken(claims: Record<string, unknown>) {
	const part = (value: unknown) =>
		Buffer.from(JSON.stringify(value)).toString("base64url")
	return `${part({ alg: "RS256" })}.${part(claims)}.signature`
}

const GOOD = {
	iss: "https://accounts.google.com",
	aud: CLIENT_ID,
	sub: "1029384756",
	email: "ada@example.com",
	email_verified: true,
	name: "Ada Lovelace",
	exp: Math.floor(Date.now() / 1000) + 600,
}

describe("the ID token", () => {
	it("reads the person out of a good one", async () => {
		const { readIdToken } = await withGoogle()
		expect(readIdToken(idToken(GOOD))).toEqual({
			subject: "1029384756",
			email: "ada@example.com",
			emailVerified: true,
			name: "Ada Lovelace",
		})
	})

	it("refuses one issued by somebody else", async () => {
		const { readIdToken } = await withGoogle()
		expect(() => readIdToken(idToken({ ...GOOD, iss: "https://evil.example" }))).toThrow(
			/not issued by Google/,
		)
	})

	it("refuses one issued for a different app", async () => {
		const { readIdToken } = await withGoogle()
		expect(() => readIdToken(idToken({ ...GOOD, aud: "someone-else" }))).toThrow(
			/different app/,
		)
	})

	it("refuses an expired one", async () => {
		const { readIdToken } = await withGoogle()
		const stale = { ...GOOD, exp: Math.floor(Date.now() / 1000) - 60 }
		expect(() => readIdToken(idToken(stale))).toThrow(/expired/)
	})

	it("refuses an address Google has not verified", async () => {
		const { readIdToken } = await withGoogle()
		expect(() => readIdToken(idToken({ ...GOOD, email_verified: false }))).toThrow(
			/not verified/,
		)
	})

	it("refuses something that is not a token at all", async () => {
		const { readIdToken } = await withGoogle()
		expect(() => readIdToken("not.a.token")).toThrow(/malformed/)
	})
})

describe("starting a sign-in", () => {
	it("asks Google for exactly what it needs, with PKCE", async () => {
		const { beginSignIn, redirectUri } = await withGoogle()
		const url = new URL(await beginSignIn("/home"))

		expect(url.origin + url.pathname).toBe(
			"https://accounts.google.com/o/oauth2/v2/auth",
		)
		expect(url.searchParams.get("client_id")).toBe(CLIENT_ID)
		expect(url.searchParams.get("redirect_uri")).toBe(redirectUri())
		expect(url.searchParams.get("response_type")).toBe("code")
		expect(url.searchParams.get("scope")).toBe("openid email profile")
		expect(url.searchParams.get("code_challenge_method")).toBe("S256")
		expect(url.searchParams.get("code_challenge")).toBeTruthy()
		expect(url.searchParams.get("state")).toBeTruthy()
	})

	it("never puts the state or the verifier in the database as themselves", async () => {
		const { beginSignIn } = await withGoogle()
		const url = new URL(await beginSignIn())
		const state = url.searchParams.get("state")!

		const rows = await sql<{ state_hash: string }>("select state_hash from oauth_states")
		expect(rows).toHaveLength(1)
		expect(rows[0]!.state_hash).not.toBe(state)
		expect(url.searchParams.get("code_challenge")).not.toBe(rows[0]!.state_hash)
	})

	it("spends a state once and refuses it after", async () => {
		const { beginSignIn, consumeState } = await withGoogle()
		const state = new URL(await beginSignIn("/wallet")).searchParams.get("state")!

		const first = await consumeState(state)
		expect(first?.redirect_to).toBe("/wallet")
		expect(await consumeState(state)).toBeNull()
	})

	it("refuses a state nobody issued", async () => {
		const { consumeState } = await withGoogle()
		expect(await consumeState("invented")).toBeNull()
	})

	it("will not send anybody off our own site", async () => {
		const { safeRedirect } = await withGoogle()
		expect(safeRedirect("/wallet")).toBe("/wallet")
		expect(safeRedirect("https://evil.example")).toBe("/home")
		expect(safeRedirect("//evil.example")).toBe("/home")
	})
})

describe("which account a Google profile belongs to", () => {
	const profile = { subject: "1029384756", email: "ada@example.com", name: "Ada" }

	it("makes one, already verified, when the address is new and consent was given", async () => {
		const { linkOrCreate } = await import("../src/routes/auth.js")
		const account = await linkOrCreate(profile, true)
		expect(account).not.toBeNull()
		expect(account!.email).toBe("ada@example.com")
		expect(account!.emailVerifiedAt).not.toBeNull()
		expect(account!.hasPassword).toBe(false)
	})

	it("retires the password on an address nobody had proved", async () => {
		/* A squatter signs up as ada@example.com, an address they do not own,
		   and waits. The real Ada arrives through Google. She must get the
		   account; the squatter must not keep a way in. */
		const { createAccount } = await import("../src/accounts.js")
		const { createSession, readSession } = await import("../src/sessions.js")
		const squatted = await createAccount({
			email: "ada@example.com",
			password: "correct horse battery",
		})
		const theirs = await createSession(squatted.id)

		const { linkOrCreate } = await import("../src/routes/auth.js")
		const account = await linkOrCreate(profile)

		expect(account!.id).toBe(squatted.id)
		expect(account!.hasPassword).toBe(false)
		expect(account!.emailVerifiedAt).not.toBeNull()
		expect(await readSession(theirs.token)).toBeNull()
	})

	it("leaves the password alone on an address already proved", async () => {
		const { createAccount } = await import("../src/accounts.js")
		const owner = await createAccount({
			email: "ada@example.com",
			password: "correct horse battery",
			emailVerified: true,
		})

		const { linkOrCreate } = await import("../src/routes/auth.js")
		const account = await linkOrCreate(profile)

		expect(account!.id).toBe(owner.id)
		expect(account!.hasPassword).toBe(true)
	})

	it("makes nobody when the box was never ticked", async () => {
		const { linkOrCreate } = await import("../src/routes/auth.js")
		expect(await linkOrCreate(profile)).toBeNull()
		expect(await sql("select id from accounts")).toHaveLength(0)
	})

	it("writes down what was agreed to, and when", async () => {
		const { linkOrCreate } = await import("../src/routes/auth.js")
		const { consentFor, TERMS_VERSION } = await import("../src/consent.js")
		const account = await linkOrCreate(profile, true)
		const consent = await consentFor(account!.id)
		expect(consent.version).toBe(TERMS_VERSION)
		expect(consent.acceptedAt).not.toBeNull()
		expect(consent.ageConfirmedAt).not.toBeNull()
		expect(consent.current).toBe(true)
	})

	it("returns the same account the second time, not a new one", async () => {
		const { linkOrCreate } = await import("../src/routes/auth.js")
		const first = await linkOrCreate(profile, true)
		const second = await linkOrCreate(profile, true)
		expect(second!.id).toBe(first!.id)

		const rows = await sql("select id from accounts")
		expect(rows).toHaveLength(1)
	})

	it("links to the account that already signed up with a password", async () => {
		const { createAccount } = await import("../src/accounts.js")
		const { linkOrCreate } = await import("../src/routes/auth.js")

		const existing = await createAccount({
			email: "ada@example.com",
			password: "correct horse battery",
		})
		expect(existing.emailVerifiedAt).toBeNull()

		/* An existing account is found, not created, so no consent is needed
		   to link: they already agreed when they signed up. */
		const linked = await linkOrCreate(profile)
		expect(linked!.id).toBe(existing.id)
		expect((await sql("select id from accounts")).length).toBe(1)

		/* Google has verified the address, so ours is verified too. The
		   password goes, though: this account had never proved the address,
		   so whoever set that password was never shown to own it. */
		const { findById } = await import("../src/accounts.js")
		const after = await findById(existing.id)
		expect(after?.emailVerifiedAt).not.toBeNull()
		expect(after?.hasPassword).toBe(false)
	})
})
