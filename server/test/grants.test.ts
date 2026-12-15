import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { sql } from "../src/db.js"
import { actionHash, consumeGrant, createGrant, isAction } from "../src/grants.js"
import { hashToken } from "../src/lib/ids.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function account(email = "ada@example.com") {
	const made = await createAccount({ email, password: null, name: "Ada" })
	return made.id
}

const PAYMENT = { destination: "GABC", amount: "2.0000000", asset: "XLM" }

describe("actionHash", () => {
	it("does not care what order the details were built in", () => {
		const a = actionHash("stellar.payment", { destination: "GABC", amount: "2" })
		const b = actionHash("stellar.payment", { amount: "2", destination: "GABC" })
		expect(a).toBe(b)
	})

	it("changes when anything about the action changes", () => {
		const base = actionHash("stellar.payment", PAYMENT)
		expect(actionHash("stellar.payment", { ...PAYMENT, amount: "2000.0000000" })).not.toBe(base)
		expect(actionHash("stellar.payment", { ...PAYMENT, destination: "GXYZ" })).not.toBe(base)
		expect(actionHash("leash.create", PAYMENT)).not.toBe(base)
	})

	it("does not let a number and a string collide", () => {
		expect(actionHash("stellar.payment", { amount: 2 })).not.toBe(
			actionHash("stellar.payment", { amount: "2" }),
		)
	})
})

describe("isAction", () => {
	it("only knows the actions Rinde can sign", () => {
		expect(isAction("stellar.payment")).toBe(true)
		expect(isAction("drain.everything")).toBe(false)
	})
})

describe("a grant", () => {
	it("is stored hashed, never as the token", async () => {
		const id = await account()
		const hash = actionHash("stellar.payment", PAYMENT)
		const grant = await createGrant(id, "stellar.payment", hash)

		const [row] = await sql<{ token_hash: string }>(
			"select token_hash from signing_grants where account_id = $1",
			[id],
		)
		expect(row!.token_hash).toBe(hashToken(grant.token))
		expect(row!.token_hash).not.toBe(grant.token)
	})

	it("spends once and never again", async () => {
		const id = await account()
		const hash = actionHash("stellar.payment", PAYMENT)
		const grant = await createGrant(id, "stellar.payment", hash)

		expect(await consumeGrant(grant.token, id, "stellar.payment", hash)).toEqual({ ok: true })
		expect(await consumeGrant(grant.token, id, "stellar.payment", hash)).toEqual({
			ok: false,
			reason: "spent",
		})
	})

	it("lets exactly one of two racing requests through", async () => {
		const id = await account()
		const hash = actionHash("stellar.payment", PAYMENT)
		const grant = await createGrant(id, "stellar.payment", hash)

		const both = await Promise.all([
			consumeGrant(grant.token, id, "stellar.payment", hash),
			consumeGrant(grant.token, id, "stellar.payment", hash),
		])
		expect(both.filter((verdict) => verdict.ok)).toHaveLength(1)
	})

	it("will not sign a different payment than the one it confirmed", async () => {
		const id = await account()
		const grant = await createGrant(
			id,
			"stellar.payment",
			actionHash("stellar.payment", PAYMENT),
		)

		const bigger = actionHash("stellar.payment", { ...PAYMENT, amount: "2000.0000000" })
		expect(await consumeGrant(grant.token, id, "stellar.payment", bigger)).toEqual({
			ok: false,
			reason: "mismatch",
		})
		/* The refusal does not spend it. The right payment still goes through. */
		expect(
			await consumeGrant(grant.token, id, "stellar.payment", actionHash("stellar.payment", PAYMENT)),
		).toEqual({ ok: true })
	})

	it("will not sign a different kind of action", async () => {
		const id = await account()
		const hash = actionHash("stellar.payment", PAYMENT)
		const grant = await createGrant(id, "stellar.payment", hash)
		expect(await consumeGrant(grant.token, id, "leash.create", hash)).toEqual({
			ok: false,
			reason: "mismatch",
		})
	})

	it("belongs to one account", async () => {
		const ada = await account("ada@example.com")
		const charles = await account("charles@example.com")
		const hash = actionHash("stellar.payment", PAYMENT)
		const grant = await createGrant(ada, "stellar.payment", hash)

		expect(await consumeGrant(grant.token, charles, "stellar.payment", hash)).toEqual({
			ok: false,
			reason: "unknown",
		})
	})

	it("is refused once it has expired", async () => {
		const id = await account()
		const hash = actionHash("stellar.payment", PAYMENT)
		const grant = await createGrant(id, "stellar.payment", hash)
		await sql("update signing_grants set expires_at = now() - interval '1 minute'")

		expect(await consumeGrant(grant.token, id, "stellar.payment", hash)).toEqual({
			ok: false,
			reason: "expired",
		})
	})

	it("is unknown when it was never issued", async () => {
		const id = await account()
		expect(
			await consumeGrant("made-up", id, "stellar.payment", actionHash("stellar.payment", PAYMENT)),
		).toEqual({ ok: false, reason: "unknown" })
	})
})
