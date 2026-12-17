import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../src/app.js"
import { consentFor, TERMS_VERSION } from "../src/consent.js"
import { sql } from "../src/db.js"
import { COOKIE_NAME, readSession } from "../src/sessions.js"
import { close, reset } from "./db.js"

const app = createApp()
const ORIGIN = "http://localhost:5173"

beforeEach(reset)
afterAll(close)

type Reply = { res: Response; body: any; cookie: string | null }

async function call(
	path: string,
	init: { method?: string; body?: unknown; cookie?: string | null } = {},
): Promise<Reply> {
	const headers: Record<string, string> = { Origin: ORIGIN }
	if (init.body !== undefined) headers["Content-Type"] = "application/json"
	if (init.cookie) headers["Cookie"] = `${COOKIE_NAME}=${init.cookie}`

	const res = await app.request(`http://api.test${path}`, {
		method: init.method ?? (init.body === undefined ? "GET" : "POST"),
		headers,
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
	})

	const setCookie = res.headers.get("set-cookie")
	const cookie = setCookie?.match(new RegExp(`${COOKIE_NAME}=([^;]*)`))?.[1] ?? null
	const text = await res.text()
	return { res, body: text ? JSON.parse(text) : null, cookie: cookie || null }
}

const PASSWORD = "correct horse battery staple"

async function signUp(email = "ada@example.com") {
	return call("/v1/auth/signup", {
		body: { email, password: PASSWORD, name: "Ada", acceptedTerms: true, ageConfirmed: true },
	})
}

// ------------------------------------------------------------------ signup

describe("POST /v1/auth/signup", () => {
	it("creates the account and hands back a session cookie", async () => {
		const { res, body, cookie } = await signUp()
		expect(res.status).toBe(201)
		expect(body.account.email).toBe("ada@example.com")
		expect(body.account).not.toHaveProperty("passwordHash")
		expect(cookie).toBeTruthy()
		expect((await readSession(cookie!))?.accountId).toBe(body.account.id)
	})

	it("refuses a signup with nothing agreed to", async () => {
		const { res, body } = await call("/v1/auth/signup", {
			body: { email: "ada@example.com", password: PASSWORD },
		})
		expect(res.status).toBe(400)
		expect(body.error).toMatch(/agree|18/)
		expect(await sql("select id from accounts")).toHaveLength(0)
	})

	it("refuses somebody who will not say they are 18", async () => {
		const { res, body } = await call("/v1/auth/signup", {
			body: {
				email: "ada@example.com",
				password: PASSWORD,
				acceptedTerms: true,
				ageConfirmed: false,
			},
		})
		expect(res.status).toBe(400)
		expect(body.error).toContain("18")
	})

	it("writes down the agreement with its version", async () => {
		const { body } = await signUp()
		const consent = await consentFor(body.account.id as string)
		expect(consent.version).toBe(TERMS_VERSION)
		expect(consent.acceptedAt).not.toBeNull()
		expect(consent.ageConfirmedAt).not.toBeNull()
	})

	it("sets the cookie HttpOnly and SameSite=Lax", async () => {
		const { res } = await signUp()
		const header = res.headers.get("set-cookie") ?? ""
		expect(header).toContain("HttpOnly")
		expect(header).toContain("SameSite=Lax")
		expect(header).toContain("Path=/")
	})

	it("refuses a password a person would actually guess at", async () => {
		const { res, body } = await call("/v1/auth/signup", {
			body: {
				email: "ada@example.com",
				password: "short",
				acceptedTerms: true,
				ageConfirmed: true,
			},
		})
		expect(res.status).toBe(400)
		expect(body.error).toContain("12 characters")
	})

	it("refuses a second account on one address, without confirming it exists", async () => {
		await signUp()
		const { res, body } = await signUp()
		expect(res.status).toBe(409)
		expect(body.error).not.toContain("already")
		expect(body.error).toContain("Try signing in")
	})

	it("writes a verification token nobody can read back out", async () => {
		const { body } = await signUp()
		const rows = await sql<{ token_hash: string; consumed_at: Date | null }>(
			"select token_hash, consumed_at from email_verifications where account_id = $1",
			[body.account.id],
		)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.consumed_at).toBeNull()
		expect(JSON.stringify(body)).not.toContain(rows[0]!.token_hash)
	})
})

// ------------------------------------------------------------------- login

describe("POST /v1/auth/login", () => {
	it("signs a known person in", async () => {
		await signUp()
		const { res, body, cookie } = await call("/v1/auth/login", {
			body: { email: "ADA@example.com", password: PASSWORD },
		})
		expect(res.status).toBe(200)
		expect(body.account.email).toBe("ada@example.com")
		expect((await readSession(cookie!))?.accountId).toBe(body.account.id)
	})

	it("gives the same answer for a wrong password and an unknown address", async () => {
		await signUp()
		const wrong = await call("/v1/auth/login", {
			body: { email: "ada@example.com", password: "not the password" },
		})
		const unknown = await call("/v1/auth/login", {
			body: { email: "nobody@example.com", password: "not the password" },
		})
		expect(wrong.res.status).toBe(401)
		expect(unknown.res.status).toBe(401)
		expect(wrong.body).toEqual(unknown.body)
	})

	it("stops after ten tries on one address", async () => {
		await signUp()
		let last = await call("/v1/auth/login", {
			body: { email: "ada@example.com", password: "wrong" },
		})
		for (let i = 0; i < 10; i++) {
			last = await call("/v1/auth/login", {
				body: { email: "ada@example.com", password: "wrong" },
			})
		}
		expect(last.res.status).toBe(429)
		expect(last.body.retryAfterSeconds).toBeGreaterThan(0)

		/* And the lock is on that address, not on everybody. */
		await call("/v1/auth/signup", {
			body: {
				email: "kofi@example.com",
				password: PASSWORD,
				acceptedTerms: true,
				ageConfirmed: true,
			},
		})
		const other = await call("/v1/auth/login", {
			body: { email: "kofi@example.com", password: PASSWORD },
		})
		expect(other.res.status).toBe(200)
	})
})

// ------------------------------------------------------------------ logout

describe("logging out", () => {
	it("kills the session and clears the cookie", async () => {
		const { cookie } = await signUp()
		const out = await call("/v1/auth/logout", { method: "POST", cookie })
		expect(out.res.status).toBe(200)
		expect(out.res.headers.get("set-cookie")).toContain("Max-Age=0")
		expect(await readSession(cookie!)).toBeNull()
	})

	it("signs out everywhere when asked", async () => {
		const first = await signUp()
		const second = await call("/v1/auth/login", {
			body: { email: "ada@example.com", password: PASSWORD },
		})

		const out = await call("/v1/auth/logout-all", {
			method: "POST",
			cookie: first.cookie,
		})
		expect(out.body.signedOut).toBe(2)
		expect(await readSession(first.cookie!)).toBeNull()
		expect(await readSession(second.cookie!)).toBeNull()
	})
})

// -------------------------------------------------------------- verifying

describe("POST /v1/auth/verify", () => {
	async function tokenFor(accountId: string) {
		/* The real token only exists in the email. A test reaches for the row
		   and makes its own, which is the same path the link takes. */
		const { createVerification } = await import("../src/lib/email.js")
		return createVerification(accountId, "ada@example.com")
	}

	it("marks the address verified, once", async () => {
		const { body, cookie } = await signUp()
		expect(body.account.emailVerifiedAt).toBeNull()
		const token = await tokenFor(body.account.id)

		const first = await call("/v1/auth/verify", { body: { token } })
		expect(first.res.status).toBe(200)

		const me = await call("/v1/me", { cookie })
		expect(me.body.account.emailVerifiedAt).not.toBeNull()

		/* The same link a second time does nothing, which is what stops a
		   forwarded email from being worth anything. */
		const again = await call("/v1/auth/verify", { body: { token } })
		expect(again.res.status).toBe(400)
	})

	it("refuses a token nobody issued", async () => {
		const { res } = await call("/v1/auth/verify", { body: { token: "made up" } })
		expect(res.status).toBe(400)
	})
})

// ------------------------------------------------------------------ Google

describe("GET /v1/auth/google", () => {
	it("says so plainly when it has no credentials", async () => {
		const { res, body } = await call("/v1/auth/google")
		expect(res.status).toBe(503)
		expect(body.error).toContain("not configured")
	})
})

// ------------------------------------------------------- cross site posts

describe("a POST from somewhere else", () => {
	it("is refused before it reaches a handler", async () => {
		const res = await app.request("http://api.test/v1/auth/login", {
			method: "POST",
			headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
			body: JSON.stringify({ email: "ada@example.com", password: PASSWORD }),
		})
		expect(res.status).toBe(403)
	})
})
