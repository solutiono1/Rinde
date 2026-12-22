import { describe, expect, it } from "vitest"
import { BenjiFund, BENJI_ISSUER, BENJI_TODO } from "../src/fund/benji.js"
import { DemoFund, FUND_CONTRACT } from "../src/fund/demo.js"
import { fund, resetFund } from "../src/fund/index.js"
import { FUND_DEFAULTS, FUND_LIMITS } from "../src/fund/settings.js"
import { spendableFrom } from "../src/fund/spend.js"
import { FundUnavailable } from "../src/fund/types.js"
import { fromStroops, toStroops } from "../src/soroban.js"

/** Each test is named after what it stops happening. */

describe("stroops", () => {
	it("does not lose the seventh decimal place", () => {
		expect(toStroops("1")).toBe(10_000_000n)
		expect(toStroops("0.0000001")).toBe(1n)
		expect(toStroops("25.5")).toBe(255_000_000n)
		expect(toStroops("1234.1234567")).toBe(12_341_234_567n)
	})

	it("round trips, so a redemption is for what the payment asked", () => {
		for (const amount of ["0.0000001", "1", "25.5", "999.9999999", "1234.1234567"]) {
			expect(fromStroops(toStroops(amount))).toBe(Number(amount).toFixed(7))
		}
	})

	it("keeps the sign on the way back", () => {
		expect(fromStroops(-255_000_000n)).toBe("-25.5000000")
	})
})

describe("what an account can actually spend", () => {
	it("keeps back the reserve Stellar will not let go of", () => {
		/* Two base reserves at 0.5 each, plus fee headroom. Ten on the balance
		   is not ten to spend, and a payment that assumes it is gets refused by
		   Horizon with a code nobody reads. */
		expect(spendableFrom([{ asset: "XLM", amount: "10" }])).toBeCloseTo(8.99, 5)
	})

	it("counts a trustline against the reserve", () => {
		expect(spendableFrom([{ asset: "XLM", amount: "10" }], 1)).toBeCloseTo(8.49, 5)
	})

	it("never reports a negative, so nothing downstream does arithmetic on one", () => {
		expect(spendableFrom([{ asset: "XLM", amount: "0.5" }])).toBe(0)
		expect(spendableFrom([])).toBe(0)
	})

	it("ignores balances that are not the one being spent", () => {
		expect(spendableFrom([{ asset: "USDC", amount: "500" }])).toBe(0)
	})
})

describe("BENJI", () => {
	it("refuses every call, rather than pretending to hold a real fund", async () => {
		const benji = new BenjiFund()
		expect(benji.configured).toBe(false)
		await expect(benji.rates("mainnet")).rejects.toBeInstanceOf(FundUnavailable)
		await expect(benji.deposit()).rejects.toBeInstanceOf(FundUnavailable)
		await expect(benji.redeem()).rejects.toBeInstanceOf(FundUnavailable)
	})

	it("says why in a sentence a person can act on", () => {
		expect(new BenjiFund().describe()).toContain("authorized")
		expect(BENJI_TODO.length).toBeGreaterThan(3)
	})

	it("pins the issuer, because sixty five issuers use the code BENJI", () => {
		/* Read off Franklin Templeton's own stellar.toml. Matching on the asset
		   code alone would match `dtcc.trade` and friends just as happily. */
		expect(BENJI_ISSUER).toBe("GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5")
		expect(BENJI_ISSUER).toHaveLength(56)
	})
})

describe("the testnet stand-in", () => {
	it("exists on testnet and nowhere else", () => {
		expect(FUND_CONTRACT.testnet).toMatch(/^C[A-Z2-7]{55}$/)
		expect(FUND_CONTRACT.mainnet).toBeNull()
	})

	it("admits what it is", () => {
		expect(new DemoFund().describe()).toContain("stand-in")
	})

	it("will not run on mainnet, even if somebody asks it to", async () => {
		const demo = new DemoFund()
		await expect(demo.rates("mainnet")).rejects.toBeInstanceOf(FundUnavailable)
	})
})

describe("which fund is behind a balance", () => {
	it("is decided once and is the stand-in on testnet", () => {
		resetFund()
		expect(fund().name).toBe("rinde-fund-testnet")
		expect(fund()).toBe(fund())
	})

	it("keeps a float in cash, so an account can still pay a fee", () => {
		expect(FUND_DEFAULTS.float).toBeGreaterThan(1)
		expect(FUND_DEFAULTS.minimum).toBeGreaterThan(0)
		expect(FUND_DEFAULTS.minimum).toBeLessThan(FUND_DEFAULTS.float)
	})

	it("will not let the float go below what keeps the account open", () => {
		/* Stellar charges an account two base reserves of 0.5 to exist. A
		   float under that closes it, so the floor is not a preference. */
		expect(FUND_LIMITS.float.min).toBeGreaterThanOrEqual(1)
	})
})
