import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp } from "../src/app.js"
import { COOKIE_NAME } from "../src/sessions.js"
import { FaucetCoolingDown, FundingFailed, topUpOnTestnet } from "../src/stellar.js"
import { close, reset } from "./db.js"

const app = createApp()
const ORIGIN = "http://localhost:5173"
const SOMEBODY = "GD3HL2VYA4LGFN6KCS7ZGJGLSX4TKFWRIW4F3REYHTJ33ETNZOOCSG5C"

beforeEach(reset)
afterEach(() => vi.unstubAllGlobals())
afterAll(close)

async function call(
	path: string,
	init: { method?: string; body?: unknown; cookie?: string | null } = {},
) {
	const headers: Record<string, string> = { Origin: ORIGIN }
	if (init.body !== undefined) headers["Content-Type"] = "application/json"
	if (init.cookie) headers["Cookie"] = `${COOKIE_NAME}=${init.cookie}`
	const res = await app.request(`http://api.test${path}`, {
		method: init.method ?? (init.body === undefined ? "GET" : "POST"),
		headers,
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
	})
	const cookie =
		res.headers.get("set-cookie")?.match(new RegExp(`${COOKIE_NAME}=([^;]*)`))?.[1] ?? null
	const text = await res.text()
	return { res, body: text ? JSON.parse(text) : null, cookie: cookie || null }
}

async function signedIn(email = "ada@example.com") {
	const { cookie } = await call("/v1/auth/signup", {
		body: {
			email,
			password: "correct horse battery staple",
			name: "Ada",
			acceptedTerms: true,
			ageConfirmed: true,
		},
	})
	return cookie!
}

/** Friendbot, without the network. */
function friendbot(status: number, body: unknown) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () =>
			new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
		),
	)
}

describe("asking the testnet faucet for more", () => {
	it("hands back the transaction it poured, because that is on the ledger", async () => {
		friendbot(200, { successful: true, hash: "abc123" })
		await expect(topUpOnTestnet(SOMEBODY)).resolves.toBe("abc123")
	})

	it("calls a 400 a cooldown rather than a refusal", async () => {
		/* Measured, not assumed: friendbot poured on an address already
		   holding 7,906 XLM and took it to 17,906. The immediate repeat
		   answered 400 and the balance did not move. So 400 means wait. */
		friendbot(400, { detail: "createAccountAlreadyExist" })
		await expect(topUpOnTestnet(SOMEBODY)).rejects.toBeInstanceOf(FaucetCoolingDown)
	})

	it("says so when the faucet is simply broken", async () => {
		friendbot(503, "nope")
		await expect(topUpOnTestnet(SOMEBODY)).rejects.toBeInstanceOf(FundingFailed)
	})

	it("will not call a reply with no transaction in it a success", async () => {
		friendbot(200, { successful: true })
		await expect(topUpOnTestnet(SOMEBODY)).rejects.toBeInstanceOf(FundingFailed)
	})
})

describe("POST /v1/custody/top-up", () => {
	it("is not for strangers", async () => {
		const { res } = await call("/v1/custody/top-up", { body: {} })
		expect(res.status).toBe(401)
	})

	it("says the address is not ready rather than pouring into nothing", async () => {
		/* Signing up does not make the Stellar address. It is made the first
		   time the app asks for it, so this is a real order of events and
		   not a contrived one. */
		const cookie = await signedIn()
		const { res, body } = await call("/v1/custody/top-up", { body: {}, cookie })
		expect(res.status).toBe(409)
		expect(body.error).toContain("not set up yet")
	})
})
