import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { createAccount } from "../src/accounts.js"
import {
	consentFor,
	mailToken,
	noteDeletion,
	recordConsent,
	setNews,
	TERMS_VERSION,
	unsubscribeBy,
	wantsNews,
} from "../src/consent.js"
import { sql } from "../src/db.js"
import { post, unsubscribeLink } from "../src/lib/email.js"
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

describe("what somebody agreed to", () => {
	it("is nothing until it is written down", async () => {
		const id = await someone()
		const before = await consentFor(id)
		expect(before.acceptedAt).toBeNull()
		expect(before.ageConfirmedAt).toBeNull()
		expect(before.current).toBe(false)
	})

	it("carries a date and the version that was shown", async () => {
		const id = await someone()
		await recordConsent(id)
		const after = await consentFor(id)
		expect(after.version).toBe(TERMS_VERSION)
		expect(after.acceptedAt).not.toBeNull()
		expect(after.ageConfirmedAt).toBe(after.acceptedAt)
		expect(after.current).toBe(true)
	})

	it("goes stale when the terms change", async () => {
		const id = await someone()
		await recordConsent(id)
		await sql("update accounts set terms_version = '2020-01-01' where id = $1", [id])
		expect((await consentFor(id)).current).toBe(false)
	})
})

describe("mail somebody did not ask for", () => {
	it("is off until they say yes", async () => {
		const id = await someone()
		expect(await wantsNews(id)).toBe(false)
		await setNews(id, true)
		expect(await wantsNews(id)).toBe(true)
	})

	it("stops from the link, with no sign in", async () => {
		const id = await someone()
		await setNews(id, true)
		const token = await mailToken(id)
		expect(await unsubscribeBy(token)).toBe(id)
		expect(await wantsNews(id)).toBe(false)
	})

	it("keeps only the hash of the token", async () => {
		const id = await someone()
		const token = await mailToken(id)
		const rows = await sql<{ unsubscribe_token_hash: string }>(
			"select unsubscribe_token_hash from email_preferences where account_id = $1",
			[id],
		)
		expect(rows[0]!.unsubscribe_token_hash).not.toBe(token)
		expect(rows[0]!.unsubscribe_token_hash).toHaveLength(64)
	})

	it("refuses a token that belongs to nothing", async () => {
		expect(await unsubscribeBy("made-up")).toBeNull()
	})

	it("puts the token in a link anybody can open", async () => {
		expect(unsubscribeLink("abc")).toContain("/email/unsubscribe?token=abc")
	})
})

describe("the one function that sends", () => {
	it("will not send news with nobody to unsubscribe", async () => {
		const said = await post({
			to: "ada@example.com",
			kind: "news",
			subject: "Something new",
			text: "Hello",
		})
		expect(said.sent).toBe(false)
		expect(said.reason).toBe("no unsubscribe link")
	})

	it("puts a way out in the footer of news, and a reason on account mail", async () => {
		const id = await someone()
		const lines: string[] = []
		const log = vi.spyOn(console, "log").mockImplementation((...args) => {
			lines.push(args.join(" "))
		})

		await post({ to: "ada@example.com", kind: "news", subject: "News", text: "Hello", accountId: id })
		await post({ to: "ada@example.com", kind: "account", subject: "Confirm", text: "Hello" })
		log.mockRestore()

		expect(lines[0]).toContain("/email/unsubscribe?token=")
		expect(lines[0]).toContain("Stop them")
		expect(lines[1]).not.toContain("unsubscribe")
		expect(lines[1]).toContain("You got this because somebody used this address")
		/* Both say who sent it. A mail with no sender is a mail nobody can
		   complain to. */
		for (const line of lines) expect(line).toContain("Rinde")
	})
})

describe("deleting an account", () => {
	it("takes everything tied to it with it", async () => {
		const id = await someone()
		await setNews(id, true)
		await sql(
			"insert into handles (handle, account_id, claimed_at) values ($1, $2, now())",
			["adatest", id],
		)

		await sql("update handles set released_at = now(), account_id = null where account_id = $1", [id])
		await sql("delete from accounts where id = $1", [id])

		expect(await sql("select id from accounts where id = $1", [id])).toHaveLength(0)
		expect(
			await sql("select account_id from email_preferences where account_id = $1", [id]),
		).toHaveLength(0)
		/* The name is free again, and no row points at a person who is gone. */
		const handles = await sql<{ account_id: string | null; released_at: Date | null }>(
			"select account_id, released_at from handles where handle = 'adatest'",
		)
		expect(handles[0]!.account_id).toBeNull()
		expect(handles[0]!.released_at).not.toBeNull()
	})

	it("leaves a record that the request was honoured, with no name in it", async () => {
		const id = await someone()
		await noteDeletion(id, "done", "asked for by the account holder")
		const rows = await sql<{ account_ref: string; outcome: string; done_at: Date | null }>(
			"select account_ref, outcome, done_at from deletion_requests",
		)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.outcome).toBe("done")
		expect(rows[0]!.done_at).not.toBeNull()
		expect(rows[0]!.account_ref).toBe(id)
	})

	it("records a refusal too, so a blocked request is not invisible", async () => {
		await noteDeletion("acc_gone", "refused", "money still on chain")
		const rows = await sql<{ outcome: string; detail: string }>(
			"select outcome, detail from deletion_requests",
		)
		expect(rows[0]!.outcome).toBe("refused")
		expect(rows[0]!.detail).toBe("money still on chain")
	})
})
