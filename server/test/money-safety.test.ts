import { afterAll, afterEach, describe, expect, it, vi } from "vitest"
import { toEntries } from "../src/activity.js"
import { STABLE } from "../src/assets.js"
import { createApp, MAX_BODY_BYTES } from "../src/app.js"
import { requireKnownToken, StrangeToken, TOKEN } from "../src/contracts/ids.js"
import { unwindBorrow } from "../src/fund/spend.js"
import { fateOf } from "../src/stellar.js"
import * as venues from "../src/fund/index.js"
import type { ChainAccount } from "../src/chain-accounts.js"
import { close } from "./db.js"

const ME = "GCCWDCLJRS3O23V4DANRZHNJG77AC4JL72HHCAYRGPKKDMPCW54EXRCA"
const THEM = "GB6S5VLS6VWQVRYHJR4HFK455MSSW2JBLJWLDGIQWWB5N3P2LWZDBI5T"
const HASH = "ab".repeat(32)

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})
afterAll(close)

/** Horizon, answering a script: the ledger clock, then the transaction. */
function horizon(steps: { closed: number; tx: "missing" | "down" | boolean }[]) {
	let turn = 0
	vi.stubGlobal("fetch", async (url: string) => {
		const step = steps[Math.min(turn, steps.length - 1)]!
		if (url.includes("/ledgers")) {
			return Response.json({
				_embedded: { records: [{ closed_at: new Date(step.closed * 1000).toISOString() }] },
			})
		}
		turn++
		if (step.tx === "down") return new Response("", { status: 503 })
		if (step.tx === "missing") return new Response("", { status: 404 })
		return Response.json({ successful: step.tx })
	})
}
const fast = { everyMs: 1, giveUpAfterMs: 60 }

describe("a payment nobody answered for", () => {
	it("is found on the ledger rather than called a failure", async () => {
		horizon([
			{ closed: 100, tx: "missing" },
			{ closed: 105, tx: true },
		])
		expect(await fateOf(HASH, 160, "testnet", fast)).toBe("landed")
	})

	it("is only called gone once its time limit has passed on the ledger", async () => {
		horizon([
			{ closed: 159, tx: "missing" },
			{ closed: 161, tx: "missing" },
		])
		expect(await fateOf(HASH, 160, "testnet", fast)).toBe("expired")
	})

	it("stays unknown while the ledger cannot be read", async () => {
		horizon([{ closed: 999, tx: "down" }])
		expect(await fateOf(HASH, 160, "testnet", fast)).toBe("unknown")
	})

	it("tells a failed transaction from a missing one", async () => {
		horizon([{ closed: 100, tx: false }])
		expect(await fateOf(HASH, 160, "testnet", fast)).toBe("refused")
	})
})

describe("a loan drawn for a payment that did not go", () => {
	const account = { publicKey: ME, network: "testnet" } as ChainAccount
	const lender = (debt: string, repay = vi.fn(async () => HASH)) => {
		vi.spyOn(venues, "borrowable").mockReturnValue({
			loan: async () => ({ debt }) as never,
			borrow: async () => HASH,
			repay,
		})
		return repay
	}
	const drawn = { ok: true, redeemed: null, borrowed: "5.0000000", hash: HASH } as const

	it("is paid straight back", async () => {
		const repay = lender("5.0000000")
		expect(await unwindBorrow(account, drawn, {})).toBeNull()
		expect(repay).toHaveBeenCalledWith(account, "5.0000000", { action: "fund.repay" })
	})

	it("does not ask to pay more than the pool says is owed", async () => {
		const repay = lender("4.9999999")
		expect(await unwindBorrow(account, drawn, {})).toBeNull()
		expect(repay).toHaveBeenCalledWith(account, "4.9999999", { action: "fund.repay" })
	})

	it("says what is still owed when it cannot be", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {})
		lender("5.0000000", vi.fn(async () => Promise.reject(new Error("down"))))
		expect(await unwindBorrow(account, drawn, {})).toBe("5.0000000")
	})

	it("touches nothing when there was no loan", async () => {
		const repay = lender("9.0000000")
		await unwindBorrow(account, { ...drawn, borrowed: null }, {})
		expect(repay).not.toHaveBeenCalled()
	})
})

describe("a tab written in somebody else's token", () => {
	it("is refused, and the known one is not", () => {
		expect(() => requireKnownToken(STABLE.testnet!.contract, "testnet")).toThrow(StrangeToken)
		expect(() => requireKnownToken(TOKEN.testnet!, "testnet")).not.toThrow()
	})
})

describe("the size of a request", () => {
	const post = (bytes: number) =>
		createApp().request("http://api.test/v1/auth/login", {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
			body: JSON.stringify({ email: "a".repeat(bytes), password: "x" }),
		})

	it("is capped before anything parses it", async () => {
		expect((await post(MAX_BODY_BYTES + 1)).status).toBe(413)
	})

	it("leaves an ordinary one alone", async () => {
		expect((await post(20)).status).not.toBe(413)
	})
})

describe("activity off the ledger", () => {
	const base = {
		id: "1",
		transaction_successful: true,
		transaction_hash: HASH,
		created_at: "2026-12-25T00:00:00Z",
	}
	const stable = STABLE.testnet!
	const usdc = {
		asset_type: "credit_alphanum4",
		asset_code: "USDC",
		asset_issuer: stable.issuer,
	}
	const read = (op: object) =>
		toEntries([{ ...base, ...op } as never], { publicKey: ME, network: "testnet" }, { POOL: "fund" })

	it("shows money that came in as well as money that went out", () => {
		const payment = { type: "payment", amount: "5.0000000", ...usdc }
		expect(read({ ...payment, from: THEM, to: ME })[0]).toMatchObject({
			direction: "in",
			asset: "USDC",
			party: THEM,
		})
		expect(read({ ...payment, from: ME, to: THEM })[0]).toMatchObject({ direction: "out" })
	})

	it("does not count somebody else's USDC as USDC", () => {
		expect(
			read({ type: "payment", amount: "5", ...usdc, asset_issuer: THEM, from: THEM, to: ME }),
		).toEqual([])
	})

	it("tells a loan from a withdrawal", () => {
		const call = (asset: object) =>
			read({
				type: "invoke_host_function",
				asset_balance_changes: [
					{ type: "transfer", from: "POOL", to: ME, amount: "5", ...asset },
				],
			})[0]?.kind
		expect(call(usdc)).toBe("loan")
		expect(call({ asset_type: "native" })).toBe("fund")
	})

	it("leaves out what never happened", () => {
		expect(
			read({ type: "payment", amount: "5", ...usdc, from: THEM, to: ME, transaction_successful: false }),
		).toEqual([])
	})
})
