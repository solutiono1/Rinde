import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../src/app.js"
import { sql } from "../src/db.js"
import { COOKIE_NAME } from "../src/sessions.js"
import { close, reset } from "./db.js"

const app = createApp()
const ORIGIN = "http://localhost:5173"

beforeEach(reset)
afterAll(close)

async function call(
	path: string,
	init: { method?: string; body?: unknown; cookie?: string | null } = {},
) {
	const headers: Record<string, string> = { Origin: ORIGIN }
	if (init.body !== undefined) headers["Content-Type"] = "application/json"
	if (init.cookie) headers["Cookie"] = `${COOKIE_NAME}=${init.cookie}`
	const res = await app.request(`http://api.test${path}`, {
		method: init.method ?? (init.body === undefined ? "GET" : "POST"),
		headers,
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
	})
	const cookie =
		res.headers.get("set-cookie")?.match(new RegExp(`${COOKIE_NAME}=([^;]*)`))?.[1] ?? null
	const text = await res.text()
	return { res, body: text ? JSON.parse(text) : null, cookie: cookie || null }
}

async function signedIn(email = "ada@example.com") {
	const { cookie, body } = await call("/v1/auth/signup", {
		body: {
			email,
			password: "correct horse battery staple",
			name: "Ada",
			acceptedTerms: true,
			ageConfirmed: true,
		},
	})
	return { cookie: cookie!, accountId: body.account.id as string }
}

describe("GET /v1/me", () => {
	it("turns the cookie into an account", async () => {
		const { cookie, accountId } = await signedIn()
		const { res, body } = await call("/v1/me", { cookie })
		expect(res.status).toBe(200)
		expect(body.account.id).toBe(accountId)
		expect(body.handle).toBeNull()
		expect(body.session.id).toBeTruthy()
	})

	it("is 401 with no cookie, and 401 with a made up one", async () => {
		expect((await call("/v1/me")).res.status).toBe(401)
		expect((await call("/v1/me", { cookie: "nonsense" })).res.status).toBe(401)
	})

	it("stops answering the moment the session is revoked", async () => {
		const { cookie } = await signedIn()
		await call("/v1/auth/logout", { method: "POST", cookie })
		expect((await call("/v1/me", { cookie })).res.status).toBe(401)
	})
})

describe("POST /v1/me/handle", () => {
	it("claims a free name and reports it on /me after", async () => {
		const { cookie } = await signedIn()
		const claim = await call("/v1/me/handle", { body: { handle: "Lagos" }, cookie })
		expect(claim.res.status).toBe(201)
		expect(claim.body.handle).toBe("lagos")
		expect((await call("/v1/me", { cookie })).body.handle).toBe("lagos")
	})

	it("refuses a name somebody else holds, with three that are free", async () => {
		const ada = await signedIn("ada@example.com")
		const kofi = await signedIn("kofi@example.com")
		await call("/v1/me/handle", { body: { handle: "lagos" }, cookie: ada.cookie })

		const clash = await call("/v1/me/handle", {
			body: { handle: "lagos" },
			cookie: kofi.cookie,
		})
		expect(clash.res.status).toBe(409)
		expect(clash.body.state).toBe("taken")
		expect(clash.body.suggestions).toHaveLength(3)
	})

	it("refuses a reserved name and a blocked one", async () => {
		const { cookie } = await signedIn()
		expect((await call("/v1/me/handle", { body: { handle: "support" }, cookie })).body.state).toBe("reserved")
		expect((await call("/v1/me/handle", { body: { handle: "fuuuck" }, cookie })).body.state).toBe("invalid")
	})

	it("cannot be called without a session at all", async () => {
		const { res } = await call("/v1/me/handle", { body: { handle: "lagos" } })
		expect(res.status).toBe(401)
	})
})

describe("session rotation", () => {
	it("hands out a new cookie once the old one is a day old, and kills it", async () => {
		const { cookie, accountId } = await signedIn()
		await sql(
			"update sessions set created_at = now() - interval '25 hours' where account_id = $1",
			[accountId],
		)

		const rotated = await call("/v1/me", { cookie })
		expect(rotated.res.status).toBe(200)
		expect(rotated.cookie).toBeTruthy()
		expect(rotated.cookie).not.toBe(cookie)

		/* The new one works. The old one keeps working for the minute it
		   takes the requests already in flight to land, and then it does
		   not: a token that leaked yesterday is no longer a way in. */
		expect((await call("/v1/me", { cookie: rotated.cookie })).res.status).toBe(200)
		expect((await call("/v1/me", { cookie })).res.status).toBe(200)

		await sql(
			"update sessions set revoked_at = now() - interval '1 second' where revoked_at is not null",
		)
		expect((await call("/v1/me", { cookie })).res.status).toBe(401)
	})

	it("leaves a fresh cookie alone", async () => {
		const { cookie } = await signedIn()
		expect((await call("/v1/me", { cookie })).cookie).toBeNull()
	})
})

describe("PATCH /v1/me", () => {
	it("changes the display name", async () => {
		const { cookie } = await signedIn()
		const res = await call("/v1/me", { method: "PATCH", body: { name: "Ada L" }, cookie })
		expect(res.body.account.name).toBe("Ada L")
	})
})

describe("mail and deletion", () => {
	it("says what was agreed to, and that news is off", async () => {
		const { cookie } = await signedIn()
		const { body } = await call("/v1/me", { cookie })
		expect(body.news).toBe(false)
		expect(body.consent.version).toBeTruthy()
	})

	it("turns news on and off again", async () => {
		const { cookie } = await signedIn()
		await call("/v1/me/mail", { method: "PATCH", body: { news: true }, cookie })
		expect((await call("/v1/me", { cookie })).body.news).toBe(true)
		await call("/v1/me/mail", { method: "PATCH", body: { news: false }, cookie })
		expect((await call("/v1/me", { cookie })).body.news).toBe(false)
	})

	it("will not delete an account on a cookie alone", async () => {
		const { cookie, accountId } = await signedIn()
		const { res } = await call("/v1/me", {
			method: "DELETE",
			body: { grant: "not-a-real-grant" },
			cookie,
		})
		expect(res.status).toBe(403)
		expect((await call("/v1/me", { cookie })).body.account.id).toBe(accountId)
	})
})
