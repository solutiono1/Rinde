import { describe, expect, it } from "vitest"
import { SLIPPAGE, stockFor, stockToSpend } from "../src/stocks.js"

/**
 * The arithmetic between a price and a signature.
 *
 * A path payment is given a ceiling, not a price, and the ceiling is the only
 * thing standing between a thin order book and an emptied account. These are
 * the cases that decide what that number is.
 */

describe("what a payment costs in stock", () => {
	it("asks for the quote plus the margin, so a moved price still fills", () => {
		/* 50 XLM at 10 XLM each is 5 units, and the margin makes it 5.05. */
		expect(stockToSpend("50", 10)).toBe("5.0500000")
	})

	it("matches what the ledger actually charged", () => {
		/* The live proof paid 50 XLM against a bid of 9.9 and the account gave
		   up 5.0505050. The ceiling has to be at or above that or the payment
		   would have been refused instead of landing. */
		const ceiling = Number(stockToSpend("50", 9.9))
		expect(ceiling).toBeGreaterThanOrEqual(5.050505)
	})

	it("scales with the amount, not with anything else", () => {
		const one = Number(stockToSpend("10", 10))
		const ten = Number(stockToSpend("100", 10))
		expect(ten).toBeCloseTo(one * 10, 7)
	})

	it("says no rather than guessing when nobody is bidding", () => {
		expect(stockToSpend("50", null)).toBeNull()
	})

	it("treats a nonsense bid as no bid at all", () => {
		expect(stockToSpend("50", 0)).toBeNull()
		expect(stockToSpend("50", -1)).toBeNull()
	})

	it("refuses an amount that is not an amount", () => {
		expect(stockToSpend("0", 10)).toBeNull()
		expect(stockToSpend("-5", 10)).toBeNull()
		expect(stockToSpend("banana", 10)).toBeNull()
	})

	it("keeps the margin small enough to be a margin", () => {
		/* A ceiling is a worst case a person accepts without being asked
		   again. Past a point that stops being a margin and starts being
		   permission to empty the account. */
		expect(SLIPPAGE).toBeLessThanOrEqual(0.02)
		expect(SLIPPAGE).toBeGreaterThan(0)
	})
})

describe("where the share exists", () => {
	it("is on testnet, with the locked issuer", () => {
		const stock = stockFor("testnet")
		expect(stock?.code).toBe("RAAPL")
		expect(stock?.issuer).toMatch(/^G[A-Z0-9]{55}$/)
	})

	it("is nowhere on mainnet, on purpose", () => {
		/* An asset Rinde minted itself has no business standing in for real
		   savings, so there is nothing here to accidentally switch on. */
		expect(stockFor("mainnet")).toBeNull()
	})
})
