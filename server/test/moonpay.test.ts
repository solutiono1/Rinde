import { createHmac } from "node:crypto"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { actionHash } from "../src/grants.js"
import { createAccount } from "../src/accounts.js"
import { close, reset } from "./db.js"
import {
	CASH_OUT_STAGE,
	CASH_OUT_STATES,
	findForMoonpay,
	listCashOuts,
	moveCashOut,
	startCashOut,
} from "../src/offramp/jobs.js"
import {
	MOONPAY_WIDGET,
	resetSellLimits,
	SELL_ASSET,
	sellLimits,
	sellUrl,
	signUrl,
	verifyWebhook,
	WEBHOOK_TOLERANCE_SECONDS,
} from "../src/offramp/moonpay.js"
import { checkPayment, MEMO_MAX_BYTES, paymentDetails } from "../src/payments.js"

beforeEach(reset)
afterAll(close)

async function someone() {
	const account = await createAccount({
		email: `ada${Math.random()}@example.com`,
		password: "correct horse battery staple",
	})
	return account.id
}

const CONFIG = {
	publishableKey: "pk_test_DocsVector00",
	secretKey: "sk_test_DocsVector00",
	webhookKey: "wk_test_000",
}

/* Each test is named after what it stops happening. */

describe("signing a MoonPay URL", () => {
	/* MoonPay publishes this vector so an integrator can prove their signer
	   before they ever send a request. It is pinned here because the one
	   thing everybody gets wrong is whether the question mark is signed, and
	   getting it wrong means every URL is rejected in production with a
	   message that does not say why. */
	const VECTOR =
		"https://buy-sandbox.moonpay.com/?apiKey=pk_test_DocsVector00&currencyCode=eth&walletAddress=0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe"

	it("matches MoonPay's own published signature, so the widget does not reject every URL", () => {
		const signed = signUrl(VECTOR, CONFIG.secretKey)
		const signature = new URL(signed).searchParams.get("signature")
		expect(signature).toBe("oIJxSghyzll/BLhUFdQZhkxf7DAS8REFaWr/ibO+K8Q=")
	})

	it("signs the question mark, which is the mistake their docs name", () => {
		const wrong = createHmac("sha256", CONFIG.secretKey)
			.update(new URL(VECTOR).search.slice(1))
			.digest("base64")
		/* MoonPay's docs say this exact value means you dropped the "?". */
		expect(wrong).toBe("z2PF5gVnemAZat6jSnLdgG7MB9SNX1TCrRc2bkHq8DQ=")
		expect(new URL(signUrl(VECTOR, CONFIG.secretKey)).searchParams.get("signature")).not.toBe(
			wrong,
		)
	})

	it("escapes the signature, so a slash in it does not become a path", () => {
		const signed = signUrl(VECTOR, CONFIG.secretKey)
		expect(signed).toContain("&signature=oIJxSghyzll%2F")
		expect(signed.endsWith("%3D")).toBe(true)
	})

	it("puts the signature last, because MoonPay requires that", () => {
		const signed = signUrl(VECTOR, CONFIG.secretKey)
		expect(signed.lastIndexOf("&signature=")).toBeGreaterThan(signed.lastIndexOf("&walletAddress="))
	})
})

describe("the sell URL Rinde builds", () => {
	const request = {
		amount: "200.0000000",
		refundAddress: "GCUGZWONT7GJS3U2MUSE3PZTQXUHP2HRPJPJRJMVP37VBTOEGJY2OOY4",
		fiat: "USD",
		externalTransactionId: "out_1",
		externalCustomerId: "acc_1",
		redirectUrl: "https://example.test/arrive?cashOut=out_1",
	}

	it("goes to the sandbox host, so no build can quietly point at live money", () => {
		expect(sellUrl(request, CONFIG).startsWith(MOONPAY_WIDGET.sandbox)).toBe(true)
		expect(MOONPAY_WIDGET.live).toBeNull()
	})

	it("sells XLM, which is the only Stellar asset MoonPay sells in test mode", () => {
		const url = new URL(sellUrl(request, CONFIG))
		expect(url.searchParams.get("baseCurrencyCode")).toBe("xlm")
		expect(SELL_ASSET.code).toBe("xlm")
	})

	it("sends the refund address, not a deposit address, because MoonPay names that one later", () => {
		const url = new URL(sellUrl(request, CONFIG))
		expect(url.searchParams.get("refundWalletAddress")).toBe(request.refundAddress)
		expect(url.searchParams.get("walletAddress")).toBeNull()
	})

	it("carries both ids, so a webhook can be matched whichever one it quotes", () => {
		const url = new URL(sellUrl(request, CONFIG))
		expect(url.searchParams.get("externalTransactionId")).toBe("out_1")
		expect(url.searchParams.get("externalCustomerId")).toBe("acc_1")
	})

	it("lowercases the fiat code, which is the shape MoonPay's list uses", () => {
		expect(new URL(sellUrl(request, CONFIG)).searchParams.get("quoteCurrencyCode")).toBe("usd")
	})

	it("leaves the email out when there is none, rather than sending an empty one", () => {
		expect(new URL(sellUrl(request, CONFIG)).searchParams.has("email")).toBe(false)
	})

	it("is signed, so MoonPay does not refuse it for carrying a wallet address", () => {
		expect(new URL(sellUrl(request, CONFIG)).searchParams.get("signature")).toBeTruthy()
	})
})

describe("a webhook that says money was paid out", () => {
	const body = JSON.stringify({ type: "sell_transaction_updated", data: { id: "mp_1" } })

	function header(at: number, key = CONFIG.webhookKey, payload = body) {
		const t = Math.floor(at / 1000)
		const s = createHmac("sha256", key).update(`${t}.${payload}`).digest("hex")
		return `t=${t},s=${s}`
	}

	it("is accepted when MoonPay signed it", () => {
		const now = Date.now()
		expect(verifyWebhook(header(now), body, CONFIG.webhookKey, now)).toEqual({ ok: true })
	})

	it("is refused when somebody else signed it, so nobody can mark a sale paid", () => {
		const now = Date.now()
		const forged = header(now, "not-the-key")
		expect(verifyWebhook(forged, body, CONFIG.webhookKey, now)).toEqual({
			ok: false,
			why: "mismatch",
		})
	})

	it("is refused when the body was changed after signing", () => {
		const now = Date.now()
		const head = header(now)
		const tampered = JSON.stringify({ type: "sell_transaction_updated", data: { id: "mp_2" } })
		expect(verifyWebhook(head, tampered, CONFIG.webhookKey, now)).toEqual({
			ok: false,
			why: "mismatch",
		})
	})

	it("is refused once it is old, so a valid request cannot be replayed forever", () => {
		const now = Date.now()
		const old = header(now - (WEBHOOK_TOLERANCE_SECONDS + 60) * 1000)
		expect(verifyWebhook(old, body, CONFIG.webhookKey, now)).toEqual({
			ok: false,
			why: "stale",
		})
	})

	it("is refused when no key is configured, rather than waved through", () => {
		const now = Date.now()
		expect(verifyWebhook(header(now), body, null, now)).toEqual({
			ok: false,
			why: "unconfigured",
		})
	})

	it("says which part was wrong, so a missing header is not read as a bad key", () => {
		const now = Date.now()
		expect(verifyWebhook(null, body, CONFIG.webhookKey, now).ok).toBe(false)
		expect(verifyWebhook("nonsense", body, CONFIG.webhookKey, now)).toEqual({
			ok: false,
			why: "malformed",
		})
		expect(verifyWebhook("t=abc,s=def", body, CONFIG.webhookKey, now)).toEqual({
			ok: false,
			why: "malformed",
		})
	})
})

describe("the limits MoonPay actually enforces", () => {
	const realFetch = globalThis.fetch
	afterEach(() => {
		globalThis.fetch = realFetch
		resetSellLimits()
	})

	it("asks MoonPay rather than trusting a number in the source", async () => {
		resetSellLimits()
		globalThis.fetch = (async () =>
			({
				ok: true,
				json: async () => [
					{ code: "xlm", isSellSupported: true, minSellAmount: 150, maxSellAmount: 90000 },
				],
			}) as Response) as typeof fetch

		const limits = await sellLimits()
		expect(limits).toEqual({ minimum: 150, maximum: 90000, live: true })
	})

	it("marks the fallback as a fallback, so a stale limit is not shown as checked", async () => {
		resetSellLimits()
		globalThis.fetch = (async () => {
			throw new Error("offline")
		}) as typeof fetch

		const limits = await sellLimits()
		expect(limits.live).toBe(false)
		expect(limits.minimum).toBe(SELL_ASSET.fallbackMinimum)
	})

	it("falls back rather than selling when MoonPay stops supporting XLM", async () => {
		resetSellLimits()
		globalThis.fetch = (async () =>
			({
				ok: true,
				json: async () => [{ code: "xlm", isSellSupported: false }],
			}) as Response) as typeof fetch

		expect((await sellLimits()).live).toBe(false)
	})
})

describe("the memo a deposit cannot go without", () => {
	it("is part of what the grant is hashed against, so it cannot be swapped", () => {
		const a = paymentDetails({ destination: "GABC", amount: "1", asset: "XLM", memo: "123" })
		const b = paymentDetails({ destination: "GABC", amount: "1", asset: "XLM", memo: "456" })
		expect(a.memo).not.toBe(b.memo)
	})

	it("hashes the same whether it was left out or sent empty", () => {
		const left = paymentDetails({ destination: "GABC", amount: "1", asset: "XLM" })
		const empty = paymentDetails({ destination: "GABC", amount: "1", asset: "XLM", memo: "" })
		expect(left).toEqual(empty)
	})

	it("refuses one too long for a Stellar transaction, instead of failing at submit", () => {
		const address = "GCUGZWONT7GJS3U2MUSE3PZTQXUHP2HRPJPJRJMVP37VBTOEGJY2OOY4"
		const mine = "GDJWAUGUPNDMDFJMLTMWCVINZQRTEXBQ5Z3RJ7XVTFVHZS3ROMJN7THQ"
		const fits = { destination: address, amount: "1", asset: "XLM" as const, memo: "x".repeat(MEMO_MAX_BYTES) }
		const over = { ...fits, memo: "x".repeat(MEMO_MAX_BYTES + 1) }
		expect(checkPayment(fits, mine)).toBeNull()
		expect(checkPayment(over, mine)).toBe("memo")
	})

	it("counts bytes, not characters, because Stellar's limit is in bytes", () => {
		const address = "GCUGZWONT7GJS3U2MUSE3PZTQXUHP2HRPJPJRJMVP37VBTOEGJY2OOY4"
		const mine = "GDJWAUGUPNDMDFJMLTMWCVINZQRTEXBQ5Z3RJ7XVTFVHZS3ROMJN7THQ"
		/* Ten characters, thirty bytes. */
		const wide = { destination: address, amount: "1", asset: "XLM" as const, memo: "日".repeat(10) }
		expect(checkPayment(wide, mine)).toBe("memo")
	})
})

describe("a cash out only moves from where it was", () => {
	async function sale() {
		const accountId = await someone()
		const out = await startCashOut({
			accountId,
			network: "testnet",
			amount: "200.0000000",
			fiat: "usd",
		})
		return { accountId, out }
	}

	it("starts as a draft that has told MoonPay nothing", async () => {
		const { out } = await sale()
		expect(out.state).toBe("draft")
		expect(out.moonpayId).toBeNull()
		expect(out.depositAddress).toBeNull()
		expect(out.fiat).toBe("USD")
	})

	it("refuses a second send, so a replay cannot pay MoonPay twice", async () => {
		const { out } = await sale()
		await moveCashOut(out.id, "draft", { to: "quoted", detail: "Waiting." })
		await moveCashOut(out.id, "quoted", {
			to: "awaiting_deposit",
			detail: "Ready.",
			depositAddress: "GMOONPAY",
			depositMemo: "7781",
			moonpayId: "mp_9",
		})

		const won = await moveCashOut(out.id, "awaiting_deposit", { to: "sent", detail: "Sending." })
		const lost = await moveCashOut(out.id, "awaiting_deposit", { to: "sent", detail: "Sending." })
		expect(won?.state).toBe("sent")
		expect(lost).toBeNull()
	})

	it("keeps the deposit address once written, so a later move cannot erase it", async () => {
		const { out } = await sale()
		await moveCashOut(out.id, "draft", { to: "quoted", detail: "Waiting." })
		await moveCashOut(out.id, "quoted", {
			to: "awaiting_deposit",
			detail: "Ready.",
			depositAddress: "GMOONPAY",
			depositMemo: "7781",
			moonpayId: "mp_9",
		})
		const sent = await moveCashOut(out.id, "awaiting_deposit", {
			to: "sent",
			detail: "Sending.",
			depositHash: "abc",
		})
		expect(sent?.depositAddress).toBe("GMOONPAY")
		expect(sent?.depositMemo).toBe("7781")
		expect(sent?.depositHash).toBe("abc")
	})

	it("stamps done_at only at the end, so an open sale cannot look finished", async () => {
		const { out } = await sale()
		const quoted = await moveCashOut(out.id, "draft", { to: "quoted", detail: "Waiting." })
		expect(quoted?.doneAt).toBeNull()

		await moveCashOut(out.id, "quoted", { to: "awaiting_deposit", detail: "Ready." })
		await moveCashOut(out.id, "awaiting_deposit", { to: "sent", detail: "Sending." })
		const settled = await moveCashOut(out.id, "sent", { to: "settled", detail: "Paid." })
		expect(settled?.doneAt).not.toBeNull()
	})

	it("is found by MoonPay's id or by Rinde's, so a webhook lands either way", async () => {
		const { out } = await sale()
		await moveCashOut(out.id, "draft", { to: "quoted", detail: "Waiting." })
		await moveCashOut(out.id, "quoted", {
			to: "awaiting_deposit",
			detail: "Ready.",
			moonpayId: "mp_42",
		})

		expect((await findForMoonpay("mp_42", null))?.id).toBe(out.id)
		expect((await findForMoonpay(null, out.id))?.id).toBe(out.id)
		expect(await findForMoonpay("mp_nothing", null)).toBeNull()
	})

	it("keeps one account's sales out of another's", async () => {
		const { accountId } = await sale()
		const other = await someone()
		expect(await listCashOuts(accountId)).toHaveLength(1)
		expect(await listCashOuts(other)).toHaveLength(0)
	})
})

describe("what a person is shown", () => {
	it("has a stage for every state, so no sale shows a blank", () => {
		for (const state of CASH_OUT_STATES) expect(CASH_OUT_STAGE[state]).toBeTruthy()
	})

	it("says Stopped rather than a spinner, so a dead sale does not look alive", () => {
		expect(CASH_OUT_STAGE.failed).toBe("Stopped")
	})
})

describe("what a PIN confirms when cashing out", () => {
	it("will not let a changed deposit address ride an old approval", () => {
		/* MoonPay names the deposit address in a webhook. One landing
		   between the PIN and the send would otherwise move the money to
		   an address the person was never shown. The approval covers the
		   address and the amount, so a change breaks the hash. */
		const shown = actionHash("moonpay.deposit", {
			cashOut: "co_1",
			destination: "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ",
			amount: "25.0000000",
			memo: "123456",
		})
		const swapped = actionHash("moonpay.deposit", {
			cashOut: "co_1",
			destination: "GCOVXY4Z4BAMSP4TJDYCAFSJGFE2WX3MDMCIZNAGPDYZBFXPQVPOZF2R",
			amount: "25.0000000",
			memo: "123456",
		})
		expect(swapped).not.toBe(shown)
	})

	it("will not let a changed amount ride one either", () => {
		const base = {
			cashOut: "co_1",
			destination: "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ",
			memo: null,
		}
		expect(actionHash("moonpay.deposit", { ...base, amount: "25.0000000" })).not.toBe(
			actionHash("moonpay.deposit", { ...base, amount: "2500.0000000" }),
		)
	})
})
