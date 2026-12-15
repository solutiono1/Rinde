import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { sql } from "../src/db.js"
import {
	MAX_FAILURES,
	changePin,
	checkPin,
	hasPin,
	setPin,
	verifyPin,
} from "../src/pins.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function account(email = "ada@example.com") {
	const made = await createAccount({ email, password: null, name: "Ada" })
	return made.id
}

describe("checkPin", () => {
	it("wants four to six digits", () => {
		expect(checkPin("139")).toBe("length")
		expect(checkPin("1395724")).toBe("length")
		expect(checkPin("13a5")).toBe("digits")
	})

	it("refuses the ones everybody tries first", () => {
		for (const pin of ["1234", "0000", "1111", "4321", "123456", "999999"]) {
			expect(checkPin(pin)).toBe("weak")
		}
	})

	it("accepts an ordinary one", () => {
		expect(checkPin("8305")).toBeNull()
		expect(checkPin("704193")).toBeNull()
	})
})

describe("the PIN", () => {
	it("is not set until it is set", async () => {
		const id = await account()
		expect(await hasPin(id)).toBe(false)
		const before = await verifyPin(id, "8305")
		expect(before).toEqual({ ok: false, reason: "not-set" })

		await setPin(id, "8305")
		expect(await hasPin(id)).toBe(true)
		expect(await verifyPin(id, "8305")).toEqual({ ok: true })
	})

	it("is never stored in the clear", async () => {
		const id = await account()
		await setPin(id, "8305")
		const [row] = await sql<{ pin_hash: string }>(
			"select pin_hash from account_pins where account_id = $1",
			[id],
		)
		expect(row!.pin_hash).not.toContain("8305")
		expect(row!.pin_hash.startsWith("$argon2id$")).toBe(true)
	})

	it("cannot be set twice without the old one", async () => {
		const id = await account()
		await setPin(id, "8305")
		await expect(setPin(id, "4071")).rejects.toThrow()
		expect(await verifyPin(id, "8305")).toEqual({ ok: true })
	})

	it("counts wrong tries and then locks", async () => {
		const id = await account()
		await setPin(id, "8305")

		for (let i = 1; i < MAX_FAILURES; i += 1) {
			const verdict = await verifyPin(id, "0001")
			expect(verdict).toEqual({ ok: false, reason: "wrong", triesLeft: MAX_FAILURES - i })
		}

		const locked = await verifyPin(id, "0001")
		expect(locked.ok).toBe(false)
		if (!locked.ok && locked.reason === "locked") {
			expect(locked.until.getTime()).toBeGreaterThan(Date.now())
		} else {
			throw new Error("expected a lock")
		}
	})

	it("stays shut to the right PIN while it is locked", async () => {
		const id = await account()
		await setPin(id, "8305")
		for (let i = 0; i < MAX_FAILURES; i += 1) await verifyPin(id, "0001")

		const verdict = await verifyPin(id, "8305")
		expect(verdict.ok).toBe(false)
		expect(!verdict.ok && verdict.reason).toBe("locked")
	})

	it("clears the counter on a correct one", async () => {
		const id = await account()
		await setPin(id, "8305")
		await verifyPin(id, "0001")
		await verifyPin(id, "0001")
		expect(await verifyPin(id, "8305")).toEqual({ ok: true })

		const next = await verifyPin(id, "0001")
		expect(next).toEqual({ ok: false, reason: "wrong", triesLeft: MAX_FAILURES - 1 })
	})

	it("changes only with the old one", async () => {
		const id = await account()
		await setPin(id, "8305")

		const refused = await changePin(id, "0001", "4071")
		expect(refused.ok).toBe(false)
		expect(await verifyPin(id, "8305")).toEqual({ ok: true })

		expect(await changePin(id, "8305", "4071")).toEqual({ ok: true })
		expect(await verifyPin(id, "4071")).toEqual({ ok: true })
		expect((await verifyPin(id, "8305")).ok).toBe(false)
	})

	it("keeps accounts apart", async () => {
		const ada = await account("ada@example.com")
		const charles = await account("charles@example.com")
		await setPin(ada, "8305")
		expect((await verifyPin(charles, "8305")).ok).toBe(false)
		expect(await verifyPin(ada, "8305")).toEqual({ ok: true })
	})
})
