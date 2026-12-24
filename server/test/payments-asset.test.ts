import { describe, expect, it } from "vitest"
import { isAssetCode, STABLE } from "../src/assets.js"
import { actionHash } from "../src/grants.js"
import { checkPayment, paymentDetails, PAYMENT_MESSAGE } from "../src/payments.js"

const ME = "GCCWDCLJRS3O23V4DANRZHNJG77AC4JL72HHCAYRGPKKDMPCW54EXRCA"
const THEM = "GB6S5VLS6VWQVRYHJR4HFK455MSSW2JBLJWLDGIQWWB5N3P2LWZDBI5T"

describe("the asset a payment carries", () => {
	it("accepts the native asset and the one a loan is drawn in", () => {
		expect(isAssetCode("XLM")).toBe(true)
		expect(isAssetCode("USDC")).toBe(true)
	})

	it("refuses anything else", () => {
		expect(isAssetCode("AAPL")).toBe(false)
		expect(
			checkPayment(
				{ destination: THEM, amount: "1", asset: "AAPL" as never },
				ME,
			),
		).toBe("unsupported")
	})

	it("passes a USDC payment that is otherwise well formed", () => {
		expect(checkPayment({ destination: THEM, amount: "1", asset: "USDC" }, ME)).toBeNull()
	})
})

describe("a grant is bound to the asset", () => {
	/* This is the one that matters. The PIN confirms a specific payment, and
	   if the asset were left out of the hash then a grant taken for a small
	   XLM transfer would also sign a USDC transfer of the same number, which
	   is a different amount of money and a loan the person never agreed to. */
	it("will not let a grant for XLM pay out USDC", () => {
		const xlm = actionHash(
			"stellar.payment",
			paymentDetails({ destination: THEM, amount: "5", asset: "XLM" }),
		)
		const usdc = actionHash(
			"stellar.payment",
			paymentDetails({ destination: THEM, amount: "5", asset: "USDC" }),
		)
		expect(xlm).not.toBe(usdc)
	})

	it("still hashes the same payment the same way twice", () => {
		const once = paymentDetails({ destination: THEM.toLowerCase(), amount: "5", asset: "USDC" })
		const twice = paymentDetails({ destination: THEM, amount: "5.0000000", asset: "USDC" })
		expect(actionHash("stellar.payment", once)).toBe(actionHash("stellar.payment", twice))
	})
})

describe("where the stable asset comes from", () => {
	it("pins an issuer, because a code on its own proves nothing", () => {
		expect(STABLE.testnet?.issuer).toMatch(/^G[A-Z2-7]{55}$/)
		expect(STABLE.testnet?.contract).toMatch(/^C[A-Z2-7]{55}$/)
	})

	it("is not guessed on mainnet", () => {
		expect(STABLE.mainnet).toBeNull()
	})

	it("tells somebody what to do when an address cannot hold it", () => {
		expect(PAYMENT_MESSAGE.trustline).toContain("trustline")
		expect(PAYMENT_MESSAGE.trustline).toContain("XLM")
	})
})
