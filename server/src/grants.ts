import { createHash } from "node:crypto"
import { one } from "./db.js"
import { hashToken, newToken } from "./lib/ids.js"

/**
 * What a pass through the PIN gate buys you.
 *
 * SECURITY.md section 2.3 wants the PIN to be a precondition on the signing
 * call itself. The honest way to do that without asking for the PIN twice in
 * one payment is to hand back something narrow: one use, a few minutes, and
 * nailed to the exact thing you agreed to.
 *
 * Nailed to it means a hash of the action and its details. A grant for "send
 * two dollars to @ada" will not sign "send two thousand dollars to @mallory",
 * because the hash in the row and the hash of what arrived do not match. That
 * is the whole point, and it is why the hash is computed here from the same
 * values the signing path uses, rather than taken from the request.
 */

export const GRANT_LIFETIME_MINUTES = 5

/** The things a grant can be for. Anything not on this list cannot be signed. */
export const ACTIONS = [
	"stellar.payment",
	"stellar.trustline",
	"leash.create",
	"leash.revoke",
	"leash.spend",
	"pledge.create",
	"pledge.resolve",
	"split.create",
	"split.settle",
	"account.setup",
	"fund.deposit",
	"fund.redeem",
	"fund.borrow",
	"fund.repay",
	"moonpay.deposit",
	"stock.buy",
	"stock.spend",
	"account.delete",
] as const

export type Action = (typeof ACTIONS)[number]

export function isAction(value: string): value is Action {
	return (ACTIONS as readonly string[]).includes(value)
}

/**
 * A stable hash of what the action moves.
 *
 * Keys are sorted, so the same intent hashes the same whichever order the
 * caller built the object in. Values are stringified, so 2 and "2" cannot
 * collide into the same grant.
 */
export function actionHash(action: Action, details: Record<string, unknown>) {
	const canonical = Object.keys(details)
		.sort()
		.map((key) => `${key}=${JSON.stringify(details[key] ?? null)}`)
		.join("&")
	return createHash("sha256").update(`${action}|${canonical}`).digest("hex")
}

export type Grant = { token: string; expiresAt: Date }

export async function createGrant(
	accountId: string,
	action: Action,
	hash: string,
): Promise<Grant> {
	const token = newToken()
	const expiresAt = new Date(Date.now() + GRANT_LIFETIME_MINUTES * 60_000)
	await one(
		`insert into signing_grants (token_hash, account_id, action, action_hash, expires_at)
		 values ($1, $2, $3, $4, $5)
		 returning token_hash`,
		[hashToken(token), accountId, action, hash, expiresAt],
	)
	return { token, expiresAt }
}

export type GrantVerdict =
	| { ok: true }
	| { ok: false; reason: "unknown" | "spent" | "expired" | "mismatch" }

/**
 * Spends the grant, or says why it cannot be spent.
 *
 * The UPDATE is the check. It only touches a row that is unspent, unexpired,
 * for this account, for this action and for this exact payload, so two
 * requests racing with the same token produce one signature and one refusal.
 * Reading first and writing after would let both through.
 *
 * When nothing is updated we read the row back to say which of the four it
 * was. That read is after the fact and cannot be raced into anything.
 */
export async function consumeGrant(
	token: string,
	accountId: string,
	action: Action,
	hash: string,
): Promise<GrantVerdict> {
	const tokenHash = hashToken(token)

	const spent = await one<{ token_hash: string }>(
		`update signing_grants
		 set used_at = now()
		 where token_hash = $1
		   and account_id = $2
		   and action = $3
		   and action_hash = $4
		   and used_at is null
		   and expires_at > now()
		 returning token_hash`,
		[tokenHash, accountId, action, hash],
	)
	if (spent) return { ok: true }

	const row = await one<{
		account_id: string
		action: string
		action_hash: string
		used_at: Date | null
		expires_at: Date
	}>(
		`select account_id, action, action_hash, used_at, expires_at
		 from signing_grants where token_hash = $1`,
		[tokenHash],
	)
	if (!row || row.account_id !== accountId) return { ok: false, reason: "unknown" }
	if (row.used_at) return { ok: false, reason: "spent" }
	if (row.expires_at.getTime() <= Date.now()) return { ok: false, reason: "expired" }
	return { ok: false, reason: "mismatch" }
}

export const GRANT_MESSAGE: Record<
	Exclude<GrantVerdict, { ok: true }>["reason"],
	string
> = {
	unknown: "Confirm your PIN again.",
	spent: "That confirmation was already used. Confirm your PIN again.",
	expired: "That confirmation expired. Confirm your PIN again.",
	mismatch: "That confirmation was for a different payment.",
}

/** Grants nobody can use any more. */
export async function sweepGrants() {
	const row = await one<{ gone: string }>(
		`with removed as (
			delete from signing_grants
			where expires_at < now() - interval '1 day'
			returning 1
		 )
		 select count(*)::text as gone from removed`,
	)
	return Number(row?.gone ?? 0)
}
