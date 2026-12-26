import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { netPrincipal, recordFlow } from "../src/fund/flows.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

/**
 * Each test is named after what it stops happening.
 *
 * Blend pays interest by moving the share price, so the chain can only say
 * what a position is worth now. Without these rows the screen could never
 * say how much of that was earned, and said nothing, forever.
 */
describe("what went in and what came out", () => {
	const owner = async () =>
		(await createAccount({ email: `a${Date.now()}@example.com`, password: "correct horse battery" })).id

	it("says nothing rather than zero when no money has ever moved", async () => {
		const id = await owner()
		/* Nothing recorded is not the same as nothing earned, and a screen
		   that shows 0.00 for the first is telling the person something
		   untrue about the second. */
		expect(await netPrincipal(id, "testnet", "blend")).toBeNull()
	})

	it("counts what was taken out against what was put in", async () => {
		const id = await owner()
		await recordFlow({ accountId: id, network: "testnet", venue: "blend", direction: "in", amount: "100.0000000", hash: "a" })
		await recordFlow({ accountId: id, network: "testnet", venue: "blend", direction: "out", amount: "30.0000000", hash: "b" })
		expect(await netPrincipal(id, "testnet", "blend")).toBe(70)
	})

	it("goes negative when somebody has taken out more than they put in", async () => {
		/* Which is not an error. Deposit 100, let it grow, take 120 back:
		   they are in for minus 20, and that is exactly their profit. */
		const id = await owner()
		await recordFlow({ accountId: id, network: "testnet", venue: "blend", direction: "in", amount: "100.0000000", hash: "c" })
		await recordFlow({ accountId: id, network: "testnet", venue: "blend", direction: "out", amount: "120.0000000", hash: "d" })
		expect(await netPrincipal(id, "testnet", "blend")).toBe(-20)
	})

	it("does not count one transaction twice when a retry writes it again", async () => {
		const id = await owner()
		for (let i = 0; i < 3; i++) {
			await recordFlow({ accountId: id, network: "testnet", venue: "blend", direction: "in", amount: "50.0000000", hash: "same" })
		}
		expect(await netPrincipal(id, "testnet", "blend")).toBe(50)
	})

	it("keeps one venue's money out of another's sums", async () => {
		const id = await owner()
		await recordFlow({ accountId: id, network: "testnet", venue: "blend", direction: "in", amount: "10.0000000", hash: "e" })
		await recordFlow({ accountId: id, network: "testnet", venue: "rinde-fund", direction: "in", amount: "999.0000000", hash: "f" })
		expect(await netPrincipal(id, "testnet", "blend")).toBe(10)
	})
})
