import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { createApp } from "../src/app.js"
import { claimHandle } from "../src/handles.js"
import { close, reset } from "./db.js"

const app = createApp()

beforeEach(reset)
afterAll(close)

function get(path: string) {
	return app.request(`http://api.test${path}`, {
		headers: { Origin: "http://localhost:5173" },
	})
}

describe("GET /v1/health", () => {
	it("reports the database it is actually talking to", async () => {
		const res = await get("/v1/health")
		expect(res.status).toBe(200)
		/* google says whether this deployment holds Google credentials. False
		   here, and false is the truthful answer rather than a hidden failure
		   at the first redirect. The custodian and the network are here for the
		   same reason: a build should never have to be guessed at. */
		expect(await res.json()).toEqual({
			ok: true,
			db: "up",
			google: false,
			network: "testnet",
			custodian: "local-dev",
			fund: "rinde-fund-testnet",
		})
	})
})

describe("GET /v1/handles/:handle", () => {
	it("says free, and lets the browser's origin read it", async () => {
		const res = await get("/v1/handles/tobilola")
		expect(res.headers.get("access-control-allow-origin")).toBe(
			"http://localhost:5173",
		)
		expect(res.headers.get("access-control-allow-credentials")).toBe("true")
		expect(await res.json()).toEqual({ state: "free", handle: "tobilola" })
	})

	it("says taken, with three ways out", async () => {
		const ada = await createAccount({
			email: "ada@example.com",
			password: "correct horse battery",
		})
		await claimHandle(ada.id, "lagos")

		const body = (await (await get("/v1/handles/lagos")).json()) as {
			state: string
			message: string
			suggestions: string[]
		}
		expect(body.state).toBe("taken")
		expect(body.message).toBe("@lagos is taken.")
		expect(body.suggestions).toHaveLength(3)
	})

	it("cleans what it is given rather than trusting it", async () => {
		const body = (await (await get("/v1/handles/La%20gos!!")).json()) as {
			handle: string
		}
		expect(body.handle).toBe("lagos")
	})

	it("answers 404 in JSON, not in HTML", async () => {
		const res = await get("/v1/nothing-here")
		expect(res.status).toBe(404)
		expect(await res.json()).toEqual({ error: "Not found." })
	})
})
