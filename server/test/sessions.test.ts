import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { sql } from "../src/db.js"
import {
	COOKIE_NAME,
	clearedCookie,
	createSession,
	readSession,
	revokeAllForAccount,
	revokeSession,
	rotateIfStale,
	sessionCookie,
} from "../src/sessions.js"
import { hashToken } from "../src/lib/ids.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function account() {
	return createAccount({ email: "ada@example.com", password: "correct horse battery" })
}

/** Backdates a session so rotation has something to act on. */
async function age(id: string, hours: number) {
	await sql(
		`update sessions set created_at = now() - ($2 || ' hours')::interval where id = $1`,
		[id, String(hours)],
	)
}

describe("sessions", () => {
	it("stores a hash, not the token in the cookie", async () => {
		const ada = await account()
		const { token, session } = await createSession(ada.id)

		const rows = await sql<{ token_hash: string }>(
			"select token_hash from sessions where id = $1",
			[session.id],
		)
		expect(rows[0]?.token_hash).toBe(hashToken(token))
		expect(rows[0]?.token_hash).not.toBe(token)
	})

	it("resolves a live token to its account", async () => {
		const ada = await account()
		const { token } = await createSession(ada.id)
		expect((await readSession(token))?.accountId).toBe(ada.id)
		expect(await readSession("not-a-real-token")).toBeNull()
		expect(await readSession(null)).toBeNull()
	})

	it("stops resolving the moment the session is revoked", async () => {
		const ada = await account()
		const { token, session } = await createSession(ada.id)
		await revokeSession(session.id)
		expect(await readSession(token)).toBeNull()
	})

	it("signs out everywhere in one operation", async () => {
		const ada = await account()
		const phone = await createSession(ada.id)
		const laptop = await createSession(ada.id)

		expect(await revokeAllForAccount(ada.id)).toBe(2)
		expect(await readSession(phone.token)).toBeNull()
		expect(await readSession(laptop.token)).toBeNull()
	})

	it("ignores a session whose time is up", async () => {
		const ada = await account()
		const { token, session } = await createSession(ada.id)
		await sql("update sessions set expires_at = now() - interval '1 minute' where id = $1", [
			session.id,
		])
		expect(await readSession(token)).toBeNull()
	})

	it("leaves a young session alone", async () => {
		const ada = await account()
		const { session } = await createSession(ada.id)
		expect(await rotateIfStale(session)).toBeNull()
	})

	it("rotates an old one and kills the token it replaces", async () => {
		const ada = await account()
		const { token, session } = await createSession(ada.id)
		await age(session.id, 25)

		const fresh = await rotateIfStale({ ...session, createdAt: new Date(Date.now() - 25 * 3_600_000) })
		expect(fresh).not.toBeNull()
		expect(fresh!.token).not.toBe(token)

		expect(await readSession(token)).toBeNull()
		expect((await readSession(fresh!.token))?.accountId).toBe(ada.id)

		const rows = await sql<{ rotated_from: string | null }>(
			"select rotated_from from sessions where id = $1",
			[fresh!.session.id],
		)
		expect(rows[0]?.rotated_from).toBe(session.id)
	})

	it("dies with its account", async () => {
		const ada = await account()
		const { token } = await createSession(ada.id)
		await sql("delete from accounts where id = $1", [ada.id])
		expect(await readSession(token)).toBeNull()
	})
})

describe("the cookie itself", () => {
	it("is HttpOnly, SameSite=Lax and scoped to the whole site", () => {
		const header = sessionCookie("abc", new Date("2030-01-01T00:00:00Z"))
		expect(header).toContain(`${COOKIE_NAME}=abc`)
		expect(header).toContain("HttpOnly")
		expect(header).toContain("SameSite=Lax")
		expect(header).toContain("Path=/")
		expect(header).toContain("Expires=")
	})

	it("clears itself on the way out", () => {
		expect(clearedCookie()).toContain("Max-Age=0")
	})
})
