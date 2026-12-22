import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import {
	BadFundSetting,
	clearFundSettings,
	FUND_DEFAULTS,
	fundSettings,
	setFundSettings,
} from "../src/fund/settings.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function someone() {
	const account = await createAccount({
		email: `ada${Math.random()}@example.com`,
		password: "correct horse battery staple",
	})
	return account.id
}

/** Each test is named after what it stops happening. */

describe("the two numbers the sweep runs on", () => {
	it("is Rinde's guess until somebody says otherwise, and says which it is", async () => {
		const settings = await fundSettings(await someone())
		expect(settings.float).toBe(FUND_DEFAULTS.float)
		expect(settings.minimum).toBe(FUND_DEFAULTS.minimum)
		expect(settings.chosen).toBe(false)
	})

	it("keeps what was chosen, so the preference is not quietly forgotten", async () => {
		const id = await someone()
		await setFundSettings(id, { float: 12, minimum: 3 })
		const read = await fundSettings(id)
		expect(read).toEqual({ float: 12, minimum: 3, chosen: true })
	})

	it("changes an existing choice instead of refusing a second one", async () => {
		const id = await someone()
		await setFundSettings(id, { float: 12, minimum: 3 })
		await setFundSettings(id, { float: 4, minimum: 0.5 })
		expect(await fundSettings(id)).toEqual({ float: 4, minimum: 0.5, chosen: true })
	})

	it("will not let a float close the account it is meant to keep open", async () => {
		const id = await someone()
		await expect(setFundSettings(id, { float: 0, minimum: 1 })).rejects.toBeInstanceOf(
			BadFundSetting,
		)
		await expect(setFundSettings(id, { float: 0.4, minimum: 1 })).rejects.toBeInstanceOf(
			BadFundSetting,
		)
	})

	it("refuses a minimum of nothing, which would sweep dust at a fee each time", async () => {
		const id = await someone()
		await expect(setFundSettings(id, { float: 5, minimum: 0 })).rejects.toBeInstanceOf(
			BadFundSetting,
		)
		await expect(setFundSettings(id, { float: 5, minimum: -1 })).rejects.toBeInstanceOf(
			BadFundSetting,
		)
	})

	it("refuses a number that is not one, rather than storing NaN", async () => {
		const id = await someone()
		await expect(
			setFundSettings(id, { float: Number.NaN, minimum: 1 }),
		).rejects.toBeInstanceOf(BadFundSetting)
		await expect(
			setFundSettings(id, { float: Number.POSITIVE_INFINITY, minimum: 1 }),
		).rejects.toBeInstanceOf(BadFundSetting)
	})

	it("keeps a bad value out entirely rather than writing half of the pair", async () => {
		const id = await someone()
		await setFundSettings(id, { float: 9, minimum: 2 })
		await expect(setFundSettings(id, { float: 0, minimum: 7 })).rejects.toThrow()
		expect(await fundSettings(id)).toEqual({ float: 9, minimum: 2, chosen: true })
	})

	it("rounds to the stroop, because a float of more decimals is not a thing", async () => {
		const id = await someone()
		const saved = await setFundSettings(id, { float: 2.123456789, minimum: 1.000000049 })
		expect(saved.float).toBe(2.1234568)
		expect(saved.minimum).toBe(1)
	})

	it("goes back to Rinde's numbers when the choice is cleared", async () => {
		const id = await someone()
		await setFundSettings(id, { float: 40, minimum: 9 })
		const cleared = await clearFundSettings(id)
		expect(cleared).toEqual({ ...FUND_DEFAULTS, chosen: false })
		expect(await fundSettings(id)).toEqual({ ...FUND_DEFAULTS, chosen: false })
	})

	it("holds one choice per account, so one person's float is not another's", async () => {
		const [a, b] = [await someone(), await someone()]
		await setFundSettings(a, { float: 50, minimum: 10 })
		expect((await fundSettings(b)).chosen).toBe(false)
		expect((await fundSettings(a)).float).toBe(50)
	})
})
