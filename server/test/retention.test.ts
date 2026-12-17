import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { sql } from "../src/db.js"
import { newId } from "../src/lib/ids.js"
import { RETENTION, sweep } from "../src/retention.js"
import { createSession, revokeAllForAccount } from "../src/sessions.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function someone() {
	const account = await createAccount({
		email: `ada${Math.random()}@example.com`,
		password: "correct horse battery staple",
	})
	return account.id
}

/** A signing row, aged by hand. */
async function logRow(accountId: string, daysAgo: number) {
	const id = newId("sig")
	await sql(
		`insert into signing_log
		   (id, account_id, chain, network, action, custodian, outcome, ip,
		    user_agent, created_at)
		 values ($1, $2, 'stellar', 'testnet', 'payment', 'server', 'signed',
		         '198.51.100.7', 'a browser', now() - make_interval(days => $3))`,
		[id, accountId, daysAgo],
	)
	return id
}

async function age(sessionId: string, daysAgo: number) {
	await sql(
		`update sessions
		    set expires_at = now() - make_interval(days => $2)
		  where id = $1`,
		[sessionId, daysAgo],
	)
}

describe("what the policy promises to forget", () => {
	it("keeps a signing row inside the window and drops one past it", async () => {
		const id = await someone()
		const young = await logRow(id, RETENTION.signingLogDays - 1)
		const old = await logRow(id, RETENTION.signingLogDays + 1)

		const { signings } = await sweep()
		expect(signings).toBe(1)

		const left = await sql<{ id: string }>(
			"select id from signing_log where account_id = $1",
			[id],
		)
		expect(left.map((r) => r.id)).toEqual([young])
		expect(left.map((r) => r.id)).not.toContain(old)
	})

	it("leaves a live session and forgets one long expired", async () => {
		const id = await someone()
		const live = await createSession(id)
		const stale = await createSession(id)
		await age(stale.session.id, RETENTION.sessionGraceDays + 1)

		const { sessions } = await sweep()
		expect(sessions).toBe(1)

		const left = await sql<{ id: string }>(
			"select id from sessions where account_id = $1",
			[id],
		)
		expect(left.map((r) => r.id)).toEqual([live.session.id])
	})

	it("forgets a revoked session only after the grace period", async () => {
		const id = await someone()
		const { session } = await createSession(id)
		await revokeAllForAccount(id)

		expect((await sweep()).sessions).toBe(0)

		await sql(
			"update sessions set revoked_at = now() - make_interval(days => $2) where id = $1",
			[session.id, RETENTION.sessionGraceDays + 1],
		)
		expect((await sweep()).sessions).toBe(1)
	})

	it("never touches the deletion record, which names nobody", async () => {
		await sql(
			`insert into deletion_requests (id, account_ref, asked_at, done_at, outcome)
			 values ($1, 'ref', now() - interval '900 days',
			         now() - interval '900 days', 'deleted')`,
			[newId("del")],
		)
		await sweep()
		const rows = await sql<{ id: string }>("select id from deletion_requests")
		expect(rows).toHaveLength(1)
	})
})
