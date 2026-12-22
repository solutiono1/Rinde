import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { EmailTaken, createAccount, findByEmail, findById } from "../src/accounts.js"
import { verifyPassword } from "../src/lib/password.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

describe("accounts", () => {
	it("stores a password as an argon2id hash, never as itself", async () => {
		const account = await createAccount({
			email: "ada@example.com",
			password: "correct horse battery staple",
			name: "Ada",
		})
		const found = await findByEmail("ada@example.com")

		expect(found?.passwordHash).toBeTruthy()
		expect(found?.passwordHash).not.toContain("correct horse")
		expect(found?.passwordHash?.startsWith("$argon2id$")).toBe(true)
		expect(
			await verifyPassword("correct horse battery staple", found!.passwordHash),
		).toBe(true)
		expect(await verifyPassword("wrong", found!.passwordHash)).toBe(false)
		expect((await findById(account.id))?.email).toBe("ada@example.com")
	})

	it("treats one address as one person whatever the casing", async () => {
		await createAccount({ email: "Ada@Example.com", password: "a".repeat(12) })
		await expect(
			createAccount({ email: "ada@example.com", password: "b".repeat(12) }),
		).rejects.toBeInstanceOf(EmailTaken)
		expect((await findByEmail("ADA@EXAMPLE.COM"))?.account.name).toBe("")
	})

	it("allows an account with no password, for the Google path", async () => {
		const account = await createAccount({
			email: "kofi@example.com",
			emailVerified: true,
		})
		expect(account.hasPassword).toBe(false)
		expect(account.emailVerifiedAt).not.toBeNull()

		/* Signing in with a password against a Google only account fails, and it
		   takes as long as a real check so it leaks nothing. */
		const found = await findByEmail("kofi@example.com")
		expect(await verifyPassword("anything", found!.passwordHash)).toBe(false)
	})
})
