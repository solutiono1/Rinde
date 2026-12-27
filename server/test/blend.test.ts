import { afterEach, describe, expect, it, vi } from "vitest"
import {
	BLEND_BORROW,
	BLEND_POOL,
	BLEND_REFUSALS,
	BLEND_RESERVE,
	BLEND_TODO,
	BlendFund,
	borrowRate,
	freeCollateral,
	maxLtv,
	supplyRate,
} from "../src/fund/blend.js"
import { venueKey, venues } from "../src/fund/index.js"
import { clearingAmount } from "../src/fund/blend.js"

/** Each test is named after what it stops happening. */

/**
 * The testnet XLM reserve, read off the pool on 2026-12-16.
 *
 * These are not invented numbers. They were taken from `get_reserve` against
 * the live testnet pool, which is the only way the curve below can be checked
 * against something other than itself.
 */
const XLM_CONFIG = {
	c_factor: 9_000_000,
	decimals: 7,
	enabled: true,
	index: 0,
	l_factor: 9_000_000,
	max_util: 9_500_000,
	r_base: 5_000,
	r_one: 300_000,
	r_three: 10_000_000,
	r_two: 2_000_000,
	reactivity: 50,
	supply_cap: 0n,
	util: 5_000_000,
}

const USDC_CONFIG = {
	...XLM_CONFIG,
	index: 3,
	r_base: 5_000,
	r_one: 300_000,
	r_two: 1_000_000,
	r_three: 10_000_000,
	util: 7_000_000,
}

const SCALAR_7 = 10_000_000n
const ONE = SCALAR_7

describe("Blend's interest curve", () => {
	it("charges the base rate and nothing else when nobody has borrowed a thing", () => {
		expect(borrowRate(XLM_CONFIG, 0n, ONE)).toBe(5_000n)
	})

	it("reaches exactly r_base plus r_one at the target, where the first slope ends", () => {
		const target = BigInt(XLM_CONFIG.util)
		expect(borrowRate(XLM_CONFIG, target, ONE)).toBe(
			BigInt(XLM_CONFIG.r_base + XLM_CONFIG.r_one),
		)
	})

	it("reaches r_base plus r_one plus r_two at 95%, where the second slope ends", () => {
		expect(borrowRate(XLM_CONFIG, 9_500_000n, ONE)).toBe(
			BigInt(XLM_CONFIG.r_base + XLM_CONFIG.r_one + XLM_CONFIG.r_two),
		)
	})

	it("climbs steeply past 95%, which is the whole point of the third slope", () => {
		const atKink = borrowRate(XLM_CONFIG, 9_500_000n, ONE)
		const past = borrowRate(XLM_CONFIG, 9_900_000n, ONE)
		expect(past).toBeGreaterThan(atKink * 3n)
	})

	it("never goes backwards as more of the pool is borrowed", () => {
		let last = -1n
		for (let util = 0n; util <= SCALAR_7; util += 100_000n) {
			const rate = borrowRate(USDC_CONFIG, util, ONE)
			expect(rate).toBeGreaterThanOrEqual(last)
			last = rate
		}
	})

	it("scales with the pool's own rate modifier rather than ignoring it", () => {
		const plain = borrowRate(USDC_CONFIG, 8_000_000n, ONE)
		const doubled = borrowRate(USDC_CONFIG, 8_000_000n, ONE * 2n)
		expect(doubled).toBeGreaterThan(plain)
	})
})

describe("what a supplier actually gets", () => {
	const reserve = (b_supply: bigint, b_rate: bigint, d_supply: bigint, d_rate: bigint) => ({
		asset: "C",
		config: XLM_CONFIG,
		scalar: 10_000_000n,
		data: {
			b_rate,
			b_supply,
			backstop_credit: 0n,
			d_rate,
			d_supply,
			ir_mod: ONE,
			last_time: 1n,
		},
	})
	const pool = { bstop_rate: 1_000_000, max_positions: 8, min_collateral: 0n, oracle: "G", status: 0 }

	it("pays nothing when nobody is borrowing, because the interest comes from borrowers", () => {
		const idle = reserve(1_000_000_000n, 1_000_000_000_000n, 0n, 1_000_000_000_000n)
		expect(supplyRate(idle, pool)).toBe(0n)
	})

	it("pays nothing out of an empty reserve rather than dividing by zero", () => {
		const empty = reserve(0n, 1_000_000_000_000n, 0n, 1_000_000_000_000n)
		expect(supplyRate(empty, pool)).toBe(0n)
	})

	it("is always below what borrowers pay, because only part of the pool is lent", () => {
		const half = reserve(2_000_000_000n, 1_000_000_000_000n, 1_000_000_000n, 1_000_000_000_000n)
		const supply = supplyRate(half, pool)
		const borrow = borrowRate(XLM_CONFIG, 5_000_000n, ONE)
		expect(supply).toBeLessThan(borrow)
		expect(supply).toBeGreaterThan(0n)
	})

	it("takes the backstop's cut off the top rather than off the borrowers", () => {
		const half = reserve(2_000_000_000n, 1_000_000_000_000n, 1_000_000_000n, 1_000_000_000_000n)
		const withBackstop = supplyRate(half, pool)
		const without = supplyRate(half, { ...pool, bstop_rate: 0 })
		expect(withBackstop).toBeLessThan(without)
	})

	it("does not read a pool lent past its own supply as more than fully lent", () => {
		const over = reserve(1_000_000_000n, 1_000_000_000_000n, 9_000_000_000n, 1_000_000_000_000n)
		const full = reserve(1_000_000_000n, 1_000_000_000_000n, 1_000_000_000n, 1_000_000_000_000n)
		expect(supplyRate(over, pool)).toBe(supplyRate(full, pool))
	})
})

describe("the Blend venue", () => {
	it("knows it cannot run on mainnet until there is a mainnet pool to run on", () => {
		expect(new BlendFund("mainnet").configured).toBe(false)
		expect(BLEND_POOL.mainnet).toBeNull()
		expect(BLEND_RESERVE.mainnet).toBeNull()
	})

	it("is ready on testnet, with a pool and a reserve that were read not remembered", () => {
		const blend = new BlendFund("testnet")
		expect(blend.configured).toBe(true)
		expect(blend.asset).toBe("XLM")
		expect(BLEND_POOL.testnet).toMatch(/^C[A-Z2-7]{55}$/)
		expect(BLEND_RESERVE.testnet?.id).toMatch(/^C[A-Z2-7]{55}$/)
	})

	it("calls itself a pool and not a fund, because it is not one", () => {
		const said = new BlendFund("testnet").describe().toLowerCase()
		expect(said).toContain("lending pool")
		expect(said).not.toContain("money market")
	})

	it("says a withdrawal can be made to wait, which is the part people get caught by", () => {
		expect(new BlendFund("testnet").describe()).toContain("wait")
		expect(BLEND_REFUSALS[1207]).toContain("still yours")
	})

	it("takes no spread, because there is nowhere in Blend's flow to take one", async () => {
		const rates = await new BlendFund("testnet").rates("testnet")
		expect(rates.spreadBps).toBe(0)
		expect(rates.netBps).toBe(rates.grossBps)
	}, 30_000)

	it("still has the mainnet work written down rather than assumed done", () => {
		expect(BLEND_TODO.length).toBeGreaterThan(3)
		expect(BLEND_TODO.join(" ")).toContain("spread")
	})
})

describe("the venues on offer", () => {
	afterEach(() => vi.unstubAllEnvs())

	it("is Blend on testnet, because a stand-in cannot lend and spending borrows", () => {
		vi.stubEnv("FUND_VENUE", "")
		expect(venueKey("testnet")).toBe("blend")
	})

	it("is Blend on mainnet, because there is no stand-in there and never will be", () => {
		vi.stubEnv("FUND_VENUE", "")
		expect(venueKey("mainnet")).toBe("blend")
	})

	it("lists the real venues, so the one that cannot take money is not hidden behind the one that can", () => {
		vi.stubEnv("FUND_VENUE", "blend")
		const listed = venues("testnet")
		expect(listed.map((v) => v.key).sort()).toEqual(["benji", "blend"])
		expect(listed.filter((v) => v.active)).toHaveLength(1)
	})

	it("shows no venue as active while a development build runs on the stand-in", () => {
		/* The suite itself runs that way. Marking Blend active would be a
		   lie about where the money in front of you actually is. */
		vi.stubEnv("FUND_VENUE", "rinde-fund")
		expect(venues("testnet").filter((v) => v.active)).toHaveLength(0)
	})

	it("never offers the stand-in as somewhere money can go", () => {
		/* It is a test double. Its yield comes from a pot an admin tops up,
		   so offering it would be offering a number we cannot honour. */
		for (const network of ["testnet", "mainnet"] as const) {
			expect(venues(network).map((v) => v.key)).not.toContain("rinde-fund")
		}
	})

	it("refuses to start in production when the stand-in is asked for", async () => {
		const { assertVenue, VenueNotForProduction } = await import("../src/fund/index.js")
		vi.stubEnv("FUND_VENUE", "rinde-fund")
		/* env.production is read when env loads, so this asserts the guard
		   through the same door the server uses at boot. */
		const { env } = await import("../src/env.js")
		if (env.production) {
			expect(() => assertVenue()).toThrow(VenueNotForProduction)
		} else {
			expect(() => assertVenue()).not.toThrow()
		}
	})

	it("admits that BENJI cannot take money, rather than listing it as if it could", () => {
		const benji = venues("testnet").find((v) => v.key === "benji")
		expect(benji?.configured).toBe(false)
		expect(benji?.active).toBe(false)
	})
})

describe("the cap on a loan", () => {
	it("refuses more than a conservative share of the position", () => {
		/* Blend's own limit on this pool is near 85%: a 0.90 collateral
		   factor on XLM against a 0.95 liability factor on USDC. Borrowing
		   that much is liquidated by an ordinary day's move, so Rinde's cap
		   has to sit well under it rather than at it. */
		expect(maxLtv()).toBeLessThan(0.85 / 2)
	})

	it("reads the cap from the environment, within reason", () => {
		const before = process.env.BLEND_MAX_LTV
		process.env.BLEND_MAX_LTV = "0.25"
		expect(maxLtv()).toBe(0.25)
		/* Above the pool's own limit the number is not a policy, it is a
		   typo, and the default is safer than honouring it. */
		process.env.BLEND_MAX_LTV = "0.99"
		expect(maxLtv()).toBe(0.4)
		process.env.BLEND_MAX_LTV = "nonsense"
		expect(maxLtv()).toBe(0.4)
		if (before === undefined) delete process.env.BLEND_MAX_LTV
		else process.env.BLEND_MAX_LTV = before
	})
})

describe("what a loan is drawn in", () => {
	it("is a stable asset, not the one backing it", () => {
		/* A loan in the same volatile asset as the collateral moves with it
		   and defeats the point of not selling. */
		expect(BLEND_BORROW.testnet?.code).toBe("USDC")
		expect(BLEND_BORROW.testnet?.id).not.toBe(BLEND_RESERVE.testnet?.id)
	})

	it("pins the issuer, because anybody can issue an asset called USDC", () => {
		expect(BLEND_BORROW.testnet?.issuer).toMatch(/^G[A-Z2-7]{55}$/)
	})

	it("is not guessed on mainnet", () => {
		expect(BLEND_BORROW.mainnet).toBeNull()
	})
})

describe("what a loan locks up", () => {
	it("leaves the whole position free when nothing is owed", () => {
		expect(freeCollateral(100, 42, 0, 0.4)).toBe(100)
	})

	it("holds back what the debt needs, and no more", () => {
		/* 100 XLM worth 42 USDC, 10 USDC owed, cap 40%. The debt needs 25
		   USDC of collateral behind it, which is 59.52 of the 100. */
		const free = freeCollateral(100, 42, 10, 0.4)
		expect(free).toBeCloseTo(100 * (1 - 25 / 42), 6)
		/* And what is left really is at the cap, not past it. */
		const remaining = 100 - free
		expect(10 / ((remaining / 100) * 42)).toBeCloseTo(0.4, 6)
	})

	it("frees nothing once the debt needs the lot", () => {
		expect(freeCollateral(100, 42, 16.8, 0.4)).toBeCloseTo(0, 6)
		/* Past the cap the answer is zero, never negative: a caller doing
		   arithmetic on it would otherwise redeem a negative amount. */
		expect(freeCollateral(100, 42, 40, 0.4)).toBe(0)
	})

	it("frees nothing when the position cannot be priced", () => {
		/* No price is not the same as no debt, and guessing here is how a
		   payment walks somebody into a liquidation. */
		expect(freeCollateral(100, 0, 10, 0.4)).toBe(0)
	})
})

describe("clearing a loan rather than shrinking it", () => {
	it("sends more than the debt, because interest does not wait for the ledger", () => {
		/* Blend works the repayment out from the liability at the moment the
		   transaction lands, which is always later than the moment the figure
		   was read. Paying the quoted number exactly is what leaves a loan
		   open at a few stroops for ever. */
		const quoted = "250.0000000"
		expect(Number(clearingAmount(quoted, 1_000))).toBeGreaterThan(Number(quoted))
	})

	it("keeps the margin small enough to be a rounding error on the screen", () => {
		const over = Number(clearingAmount("250.0000000", 1_000)) - 250
		expect(over).toBeLessThan(0.3)
	})

	it("quotes seven decimal places, which is all a Stellar amount carries", () => {
		expect(clearingAmount("1.2345678", 1_000)).toBe("1.2358024")
	})

	it("spends what is there when the margin is not, rather than being refused", () => {
		/* Borrow 25 and you hold 25, so asking for 25.025 is a transfer the
		   account cannot make and Blend refuses the whole thing with its
		   code 10. Found against the live pool. */
		expect(clearingAmount("25.0000000", 25)).toBe("25.0000000")
	})

	it("says no when there is less than the debt, instead of a pool error", () => {
		expect(clearingAmount("25.0000000", 24.5)).toBeNull()
	})
})
