import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import {
	HandleUnavailable,
	checkAvailability,
	claimHandle,
	handleFor,
} from "../src/handles.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function account(email: string) {
	return createAccount({ email, password: "correct horse battery" })
}

describe("handle availability", () => {
	it("answers free for a name nobody holds", async () => {
		expect(await checkAvailability("tobilola")).toEqual({
			state: "free",
			handle: "tobilola",
		})
	})

	it("refuses a name that is too short, before touching the database", async () => {
		const verdict = await checkAvailability("abc")
		expect(verdict.state).toBe("invalid")
		expect(verdict).toHaveProperty("message", "Handles start at 4 characters.")
	})

	it("refuses the reserved names, with somewhere else to go", async () => {
		const verdict = await checkAvailability("support")
		expect(verdict.state).toBe("reserved")
		expect(verdict).toHaveProperty("message", "@support is reserved.")
		expect((verdict as { suggestions: string[] }).suggestions.length).toBe(3)
	})

	it("keeps the word filter, and keeps Scunthorpe", async () => {
		expect((await checkAvailability("fuuuck")).state).toBe("invalid")
		expect((await checkAvailability("n1gger")).state).toBe("invalid")
		expect((await checkAvailability("scunthorpe")).state).toBe("free")
		expect((await checkAvailability("analysis")).state).toBe("free")
		expect((await checkAvailability("hassan")).state).toBe("free")
	})
})

describe("claiming", () => {
	it("takes the name off the board for everybody else", async () => {
		const ada = await account("ada@example.com")
		const kofi = await account("kofi@example.com")

		expect(await claimHandle(ada.id, "lagos")).toBe("lagos")
		expect(await handleFor(ada.id)).toBe("lagos")

		await expect(claimHandle(kofi.id, "lagos")).rejects.toBeInstanceOf(
			HandleUnavailable,
		)
		const verdict = await checkAvailability("lagos")
		expect(verdict.state).toBe("taken")
		expect((verdict as { suggestions: string[] }).suggestions).not.toContain("lagos")
	})

	it("suggests only names that are themselves free", async () => {
		const ada = await account("ada@example.com")
		const kofi = await account("kofi@example.com")
		await claimHandle(ada.id, "lagos")
		await claimHandle(kofi.id, "lagos1")

		const verdict = await checkAvailability("lagos")
		const suggestions = (verdict as { suggestions: string[] }).suggestions
		expect(suggestions).not.toContain("lagos1")
		for (const suggestion of suggestions) {
			expect((await checkAvailability(suggestion)).state).toBe("free")
		}
	})

	it("lets exactly one of two simultaneous claims win", async () => {
		const first = await account("one@example.com")
		const second = await account("two@example.com")

		/* Both read "free" before either writes. The unique index is what
		   decides, which is the only thing that can decide it. */
		const results = await Promise.allSettled([
			claimHandle(first.id, "sameday"),
			claimHandle(second.id, "sameday"),
		])
		const won = results.filter((r) => r.status === "fulfilled")
		expect(won.length).toBe(1)
	})

	it("holds one handle per account", async () => {
		const ada = await account("ada@example.com")
		await claimHandle(ada.id, "firstname")
		await expect(claimHandle(ada.id, "secondname")).rejects.toBeInstanceOf(
			HandleUnavailable,
		)
	})
})
