import { one } from "./db.js"
import { hashPassword, verifyPassword } from "./lib/password.js"

/**
 * The PIN. The lock on money, separate from the lock on the app.
 *
 * SECURITY.md section 2.3: signing in gets you into Rinde. Moving money needs
 * this as well, and it is checked on the server, on the signing path, not in
 * the screen that asks for it. A stolen cookie gets somebody your balance. It
 * does not get them your money.
 *
 * Stored the same way as the password, Argon2id, never in the clear. A PIN is
 * four to six digits, so at most a million guesses, which Argon2 alone does
 * not save you from. The lockout below is what actually saves you from it.
 */

export const MIN_PIN_LENGTH = 4
export const MAX_PIN_LENGTH = 6

/** Tries before the gate closes, and for how long it stays closed. */
export const MAX_FAILURES = 5
export const LOCK_MINUTES = 15

export type PinProblem = "length" | "digits" | "weak"

export const PIN_MESSAGE: Record<PinProblem, string> = {
	length: `Use ${MIN_PIN_LENGTH} to ${MAX_PIN_LENGTH} digits.`,
	digits: "Digits only.",
	weak: "That one is too easy to guess. Pick another.",
}

/**
 * The PINs that get tried first.
 *
 * Not a long list, because a long list of bad PINs out of a million is still a
 * rounding error. These are the ones that show up at the top of every leaked
 * set, plus anything that is one repeated digit or a straight run.
 */
const OBVIOUS = new Set([
	"1234",
	"1111",
	"0000",
	"1212",
	"7777",
	"1004",
	"2000",
	"4444",
	"2222",
	"6969",
	"9999",
	"3333",
	"5555",
	"6666",
	"1122",
	"1313",
	"8888",
	"4321",
	"2001",
	"1010",
	"123456",
	"654321",
	"111111",
	"000000",
	"121212",
	"112233",
	"123123",
	"159753",
])

function isRun(pin: string) {
	let up = true
	let down = true
	for (let i = 1; i < pin.length; i += 1) {
		const step = Number(pin[i]) - Number(pin[i - 1])
		if (step !== 1) up = false
		if (step !== -1) down = false
	}
	return up || down
}

export function checkPin(pin: string): PinProblem | null {
	if (pin.length < MIN_PIN_LENGTH || pin.length > MAX_PIN_LENGTH) return "length"
	if (!/^[0-9]+$/.test(pin)) return "digits"
	if (OBVIOUS.has(pin)) return "weak"
	if (new Set(pin).size === 1) return "weak"
	if (isRun(pin)) return "weak"
	return null
}

type PinRow = {
	pin_hash: string
	failed: number
	locked_until: Date | null
}

export async function hasPin(accountId: string) {
	const row = await one<{ account_id: string }>(
		"select account_id from account_pins where account_id = $1",
		[accountId],
	)
	return row !== null
}

export class PinAlreadySet extends Error {
	constructor() {
		super("This account already has a PIN. Change it instead.")
	}
}

/** First time only. Changing one goes through `changePin`, which asks for the old one. */
export async function setPin(accountId: string, pin: string) {
	if (await hasPin(accountId)) throw new PinAlreadySet()
	await one(
		`insert into account_pins (account_id, pin_hash) values ($1, $2)
		 on conflict (account_id) do nothing
		 returning account_id`,
		[accountId, await hashPassword(pin)],
	)
}

export type PinVerdict =
	| { ok: true }
	| { ok: false; reason: "not-set" }
	| { ok: false; reason: "locked"; until: Date }
	| { ok: false; reason: "wrong"; triesLeft: number }

/**
 * Checks the PIN and moves the counter.
 *
 * A wrong one costs a try. The fifth wrong one closes the gate for fifteen
 * minutes, and a locked gate does not even look at the PIN, so waiting out the
 * lock is the only way through. A right one clears the counter.
 *
 * The call is deliberately not told apart from a wrong PIN by its timing: the
 * hash is verified either way, because `verifyPassword` burns the same work on
 * a null hash.
 */
export async function verifyPin(accountId: string, pin: string): Promise<PinVerdict> {
	const row = await one<PinRow>(
		"select pin_hash, failed, locked_until from account_pins where account_id = $1",
		[accountId],
	)
	if (!row) {
		await verifyPassword(pin, null)
		return { ok: false, reason: "not-set" }
	}

	if (row.locked_until && row.locked_until.getTime() > Date.now()) {
		await verifyPassword(pin, null)
		return { ok: false, reason: "locked", until: row.locked_until }
	}

	if (await verifyPassword(pin, row.pin_hash)) {
		await one(
			`update account_pins
			 set failed = 0, locked_until = null, updated_at = now()
			 where account_id = $1
			 returning account_id`,
			[accountId],
		)
		return { ok: true }
	}

	/* One statement, so two wrong guesses arriving together cannot each read
	   the same count and write the same number back. */
	const after = await one<{ failed: number; locked_until: Date | null }>(
		`update account_pins
		 set failed = failed + 1,
		     locked_until = case
		         when failed + 1 >= $2 then now() + ($3 || ' minutes')::interval
		         else locked_until
		     end,
		     updated_at = now()
		 where account_id = $1
		 returning failed, locked_until`,
		[accountId, MAX_FAILURES, String(LOCK_MINUTES)],
	)

	if (after?.locked_until && after.locked_until.getTime() > Date.now()) {
		return { ok: false, reason: "locked", until: after.locked_until }
	}
	return {
		ok: false,
		reason: "wrong",
		triesLeft: Math.max(0, MAX_FAILURES - (after?.failed ?? 0)),
	}
}

/** Changing it needs the old one, and a wrong old one counts against the lockout. */
export async function changePin(accountId: string, current: string, next: string) {
	const verdict = await verifyPin(accountId, current)
	if (!verdict.ok) return verdict
	await one(
		`update account_pins set pin_hash = $2, failed = 0, locked_until = null, updated_at = now()
		 where account_id = $1 returning account_id`,
		[accountId, await hashPassword(next)],
	)
	return { ok: true } as const
}
