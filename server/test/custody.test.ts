import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../src/app.js"
import { findChainAccount, provisionChainAccount } from "../src/chain-accounts.js"
import { sql } from "../src/db.js"
import { MAX_FAILURES } from "../src/pins.js"
import { COOKIE_NAME } from "../src/sessions.js"
import { close, reset } from "./db.js"

/**
 * The gate, over HTTP.
 *
 * These tests stay off the network. Provisioning a key is local, and every
 * refusal below happens before anything would reach Horizon, which is the
 * point: a request that should not sign never gets as far as the chain.
 */

const app = createApp()
const ORIGIN = "http://localhost:5173"

beforeEach(reset)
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
	const text = await res.text()
	return { res, body: text ? JSON.parse(text) : null }
}

async function signedIn(email = "ada@example.com") {
	const res = await app.request("http://api.test/v1/auth/signup", {
		method: "POST",
		headers: { Origin: ORIGIN, "Content-Type": "application/json" },
		body: JSON.stringify({
			email,
			password: "correct horse battery staple",
			name: "Ada",
			acceptedTerms: true,
			ageConfirmed: true,
		}),
	})
	const cookie = res.headers
		.get("set-cookie")!
		.match(new RegExp(`${COOKIE_NAME}=([^;]*)`))![1]!
	const body = (await res.json()) as { account: { id: string } }
	return { cookie, accountId: body.account.id }
}

/** A PIN, set through the endpoint, so the tests use the same door people do. */
async function withPin(pin = "8305") {
	const who = await signedIn()
	const { res } = await call("/v1/custody/pin", { cookie: who.cookie, body: { pin } })
	expect(res.status).toBe(201)
	return who
}

describe("the custody endpoints need a session", () => {
	it("refuses every one of them without a cookie", async () => {
		for (const path of ["/v1/custody/pin", "/v1/custody/log", "/v1/custody/account/peek"]) {
			expect((await call(path)).res.status).toBe(401)
		}
		expect((await call("/v1/custody/pin", { body: { pin: "8305" } })).res.status).toBe(401)
	})
})

describe("POST /v1/custody/pin", () => {
	it("sets one, once", async () => {
		const { cookie } = await signedIn()
		expect((await call("/v1/custody/pin", { cookie })).body.set).toBe(false)

		const first = await call("/v1/custody/pin", { cookie, body: { pin: "8305" } })
		expect(first.res.status).toBe(201)
		expect((await call("/v1/custody/pin", { cookie })).body.set).toBe(true)

		const again = await call("/v1/custody/pin", { cookie, body: { pin: "4071" } })
		expect(again.res.status).toBe(409)
	})

	it("turns down a PIN anybody would guess", async () => {
		const { cookie } = await signedIn()
		for (const pin of ["1234", "0000", "999", "12a4"]) {
			const { res } = await call("/v1/custody/pin", { cookie, body: { pin } })
			expect(res.status).toBe(400)
		}
	})
})

describe("PUT /v1/custody/pin", () => {
	it("needs the old one", async () => {
		const { cookie } = await withPin()
		const wrong = await call("/v1/custody/pin", {
			method: "PUT",
			cookie,
			body: { current: "0001", next: "4071" },
		})
		expect(wrong.res.status).toBe(401)
		expect(wrong.body.triesLeft).toBe(MAX_FAILURES - 1)

		const right = await call("/v1/custody/pin", {
			method: "PUT",
			cookie,
			body: { current: "8305", next: "4071" },
		})
		expect(right.res.status).toBe(200)
	})
})

describe("POST /v1/custody/pin/verify", () => {
	it("hands back a grant for the action it was asked about", async () => {
		const { cookie } = await withPin()
		const { res, body } = await call("/v1/custody/pin/verify", {
			cookie,
			body: {
				pin: "8305",
				action: "stellar.payment",
				details: { destination: "GABC", amount: "2.0000000", asset: "XLM" },
			},
		})
		expect(res.status).toBe(200)
		expect(body.grant).toBeTruthy()
		expect(body.action).toBe("stellar.payment")
		expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now())
	})

	it("hands back nothing for a wrong PIN", async () => {
		const { cookie } = await withPin()
		const { res, body } = await call("/v1/custody/pin/verify", {
			cookie,
			body: { pin: "0001", action: "stellar.payment", details: {} },
		})
		expect(res.status).toBe(401)
		expect(body.grant).toBeUndefined()
	})

	it("will not issue one for an action Rinde cannot sign", async () => {
		const { cookie } = await withPin()
		const { res } = await call("/v1/custody/pin/verify", {
			cookie,
			body: { pin: "8305", action: "drain.everything", details: {} },
		})
		expect(res.status).toBe(400)
	})

	it("closes after too many wrong tries, then refuses the right PIN too", async () => {
		const { cookie } = await withPin()
		for (let i = 0; i < MAX_FAILURES; i += 1) {
			await call("/v1/custody/pin/verify", {
				cookie,
				body: { pin: "0001", action: "stellar.payment", details: {} },
			})
		}
		const { res, body } = await call("/v1/custody/pin/verify", {
			cookie,
			body: { pin: "8305", action: "stellar.payment", details: {} },
		})
		expect(res.status).toBe(423)
		expect(body.lockedUntil).toBeTruthy()
	})
})

describe("POST /v1/custody/pay", () => {
	const DESTINATION = "GDQNY3PBOJOKYZSRMK2S7LHHGWZIUISD4QORETLMXEWXBI7KFZZMKTL3"

	async function ready() {
		const who = await withPin()
		await provisionChainAccount(who.accountId, "stellar", "testnet")
		return who
	}

	async function grantFor(cookie: string, amount: string) {
		const { body } = await call("/v1/custody/pin/verify", {
			cookie,
			body: {
				pin: "8305",
				action: "stellar.payment",
				details: { destination: DESTINATION, amount, asset: "XLM" },
			},
		})
		return body.grant as string
	}

	it("refuses a session with no grant at all", async () => {
		const { cookie } = await ready()
		const { res, body } = await call("/v1/custody/pay", {
			cookie,
			body: { grant: "made-up", destination: DESTINATION, amount: "2" },
		})
		expect(res.status).toBe(403)
		expect(body.hash).toBeUndefined()
	})

	it("refuses a grant that was issued for a smaller amount", async () => {
		const { cookie } = await ready()
		const grant = await grantFor(cookie, "2.0000000")

		const { res, body } = await call("/v1/custody/pay", {
			cookie,
			body: { grant, destination: DESTINATION, amount: "2000" },
		})
		expect(res.status).toBe(403)
		expect(body.error).toContain("different payment")
	})

	it("refuses a grant that was issued for a different address", async () => {
		const { cookie } = await ready()
		const grant = await grantFor(cookie, "2.0000000")
		const elsewhere = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"

		const { res } = await call("/v1/custody/pay", {
			cookie,
			body: { grant, destination: elsewhere, amount: "2" },
		})
		expect(res.status).toBe(403)
	})

	it("refuses another account's grant", async () => {
		const mine = await ready()
		const theirs = await signedIn("charles@example.com")
		await call("/v1/custody/pin", { cookie: theirs.cookie, body: { pin: "4071" } })
		const grant = await grantFor(mine.cookie, "2.0000000")

		const { res } = await call("/v1/custody/pay", {
			cookie: theirs.cookie,
			body: { grant, destination: DESTINATION, amount: "2" },
		})
		expect(res.status).toBe(409)
	})

	it("refuses an expired grant", async () => {
		const { cookie } = await ready()
		const grant = await grantFor(cookie, "2.0000000")
		await sql("update signing_grants set expires_at = now() - interval '1 minute'")

		const { res, body } = await call("/v1/custody/pay", {
			cookie,
			body: { grant, destination: DESTINATION, amount: "2" },
		})
		expect(res.status).toBe(403)
		expect(body.error).toContain("expired")
	})

	it("checks the address before it spends the grant", async () => {
		const { cookie } = await ready()
		const grant = await grantFor(cookie, "2.0000000")

		const { res } = await call("/v1/custody/pay", {
			cookie,
			body: { grant, destination: "not-an-address", amount: "2" },
		})
		expect(res.status).toBe(400)

		/* The grant is untouched, so the person can correct the typo without
		   confirming their PIN a second time. */
		const [row] = await sql<{ used_at: Date | null }>("select used_at from signing_grants")
		expect(row!.used_at).toBeNull()
	})

	it("writes every refusal to the signing log", async () => {
		const { cookie } = await ready()
		await call("/v1/custody/pay", {
			cookie,
			body: { grant: "made-up", destination: DESTINATION, amount: "2" },
		})

		const { body } = await call("/v1/custody/log", { cookie })
		expect(body.entries).toHaveLength(1)
		expect(body.entries[0].outcome).toBe("refused")
		expect(body.entries[0].action).toBe("stellar.payment")
	})
})

describe("the chain account", () => {
	it("is made once and then kept", async () => {
		const { accountId, cookie } = await signedIn()
		const first = await provisionChainAccount(accountId, "stellar", "testnet")
		const second = await provisionChainAccount(accountId, "stellar", "testnet")
		expect(second.publicKey).toBe(first.publicKey)

		const { body } = await call("/v1/custody/account/peek", { cookie })
		expect(body.publicKey).toBe(first.publicKey)
	})

	it("survives two requests racing for it", async () => {
		const { accountId } = await signedIn()
		const [a, b] = await Promise.all([
			provisionChainAccount(accountId, "stellar", "testnet"),
			provisionChainAccount(accountId, "stellar", "testnet"),
		])
		expect(a!.publicKey).toBe(b!.publicKey)

		const rows = await sql("select 1 from chain_accounts where account_id = $1", [accountId])
		expect(rows).toHaveLength(1)
	})

	it("gives two accounts two different addresses", async () => {
		const ada = await signedIn("ada@example.com")
		const charles = await signedIn("charles@example.com")
		const one = await provisionChainAccount(ada.accountId, "stellar", "testnet")
		const two = await provisionChainAccount(charles.accountId, "stellar", "testnet")
		expect(one.publicKey).not.toBe(two.publicKey)
	})

	it("records which custodian holds the key", async () => {
		const { accountId } = await signedIn()
		await provisionChainAccount(accountId, "stellar", "testnet")
		const row = await findChainAccount(accountId, "stellar", "testnet")
		expect(row!.custodian).toBe("local-dev")
	})
})
