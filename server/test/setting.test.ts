import { afterEach, describe, expect, it } from "vitest"
import { setting } from "../src/lib/setting.js"

const held: Record<string, string | undefined> = {}
function set(name: string, value: string | undefined) {
	if (!(name in held)) held[name] = process.env[name]
	if (value === undefined) delete process.env[name]
	else process.env[name] = value
}
afterEach(() => {
	for (const [name, value] of Object.entries(held)) {
		if (value === undefined) delete process.env[name]
		else process.env[name] = value
		delete held[name]
	}
})

/* Each test is named after what it stops happening. */

describe("a blank setting does not beat its default", () => {
	it("reads blank as missing, so the fallback still applies", () => {
		set("RINDE_TEST_THING", "")
		expect(setting("RINDE_TEST_THING")).toBeUndefined()
		expect(setting("RINDE_TEST_THING") ?? "fallback").toBe("fallback")
	})

	it("reads whitespace as missing too, because a stray space is still blank", () => {
		set("RINDE_TEST_THING", "   ")
		expect(setting("RINDE_TEST_THING")).toBeUndefined()
	})

	it("keeps a real value, trimmed", () => {
		set("RINDE_TEST_THING", "  https://example.com  ")
		expect(setting("RINDE_TEST_THING")).toBe("https://example.com")
	})

	it("is undefined when the name was never set", () => {
		set("RINDE_TEST_THING", undefined)
		expect(setting("RINDE_TEST_THING")).toBeUndefined()
	})
})

describe("copying .env.example does not switch the chains off", () => {
	it("leaves every blank RPC line on its public default", async () => {
		/* This is the bug this file exists for. `.env.example` ships BASE_RPC
		   and friends blank on purpose, and `process.env.BASE_RPC ?? default`
		   let the empty string through, so copying that file as the file
		   itself tells you to left Base, Ethereum and Polygon with no
		   endpoint. Nothing said so: the doors just reported that Rinde could
		   not move money off them. */
		for (const name of ["ETHEREUM_RPC", "BASE_RPC", "POLYGON_RPC", "SOLANA_RPC"]) {
			set(name, "")
		}
		const { chainInfo } = await import("../src/chains.js")
		for (const chain of ["ethereum", "base", "polygon", "solana"] as const) {
			expect(chainInfo(chain).rpc.testnet).toMatch(/^https:\/\//)
		}
	})

	it("still lets a real override through", () => {
		set("BASE_RPC", "https://my-own-node.example.com")
		expect(setting("BASE_RPC") ?? "https://sepolia.base.org").toBe(
			"https://my-own-node.example.com",
		)
	})
})
