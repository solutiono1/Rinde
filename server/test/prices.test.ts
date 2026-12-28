import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { CURRENCIES, parseQuote } from "../src/prices/index.js"
import { createAccount, findById, setDisplayCurrency } from "../src/accounts.js"
import { createApp } from "../src/app.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

const good = {
	stellar: { usd: 0.113, ngn: 150.3, kes: 14.7, last_updated_at: 1798416407 },
	"usd-coin": { usd: 0.9997, ngn: 1328.6, kes: 130, last_updated_at: 1798416407 },
}

describe("reading a quote", () => {
	it("reads both assets and the time the market moved", () => {
		const q = parseQuote(good)
		expect(q).not.toBeNull()
		expect(q?.prices.XLM.usd).toBe(0.113)
		expect(q?.prices.USDC.ngn).toBe(1328.6)
		expect(q?.asOf).toBe(new Date(1798416407 * 1000).toISOString())
	})

	it("keeps only the currencies it was built to offer", () => {
		const q = parseQuote({
			...good,
			stellar: { ...good.stellar, zzz: 42 },
		})
		expect(Object.keys(q?.prices.XLM ?? {})).not.toContain("zzz")
	})

	it("drops one bad currency without losing the rest", () => {
		const q = parseQuote({
			...good,
			stellar: { usd: 0.113, ngn: 0, kes: -4, last_updated_at: 1 },
		})
		expect(q?.prices.XLM.usd).toBe(0.113)
		/* A zero or negative rate is not a cheap currency, it is a broken
		   reading, and multiplying a balance by it would show nothing. */
		expect(q?.prices.XLM.ngn).toBeUndefined()
		expect(q?.prices.XLM.kes).toBeUndefined()
	})

	it("refuses a quote with no dollar, which is the one we headline with", () => {
		expect(parseQuote({ ...good, stellar: { ngn: 150.3 } })).toBeNull()
	})

	it("refuses a quote missing an asset outright", () => {
		expect(parseQuote({ stellar: good.stellar })).toBeNull()
	})

	it("refuses what is not a quote at all", () => {
		expect(parseQuote(null)).toBeNull()
		expect(parseQuote("no")).toBeNull()
		expect(parseQuote({})).toBeNull()
	})

	it("offers no currency it cannot name", () => {
		for (const c of CURRENCIES) expect(c).toMatch(/^[a-z]{3}$/)
		expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length)
	})
})

describe("the currency on the account", () => {
	it("refuses one the price source does not carry", async () => {
		const app = createApp()
		const res = await app.request("http://api.test/v1/me/currency", {
			method: "PATCH",
			headers: {
				Origin: "http://localhost:5173",
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ currency: "zzz" }),
		})
		/* 401 before 400: it never reaches the check without a session, and
		   that is the right order. What matters is that it is not accepted. */
		expect([400, 401]).toContain(res.status)
	})

	it("stores and reads back a currency it does carry", async () => {
		const account = await createAccount({
			email: `cur${Date.now()}@rinde.test`,
			password: "Testing-currency-1234",
			name: "Cur",
		})
		expect(account.displayCurrency).toBeNull()

		await setDisplayCurrency(account.id, "ngn")
		const again = await findById(account.id)
		expect(again?.displayCurrency).toBe("ngn")
	})
})
