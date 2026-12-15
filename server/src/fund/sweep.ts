import type { ChainAccount } from "../chain-accounts.js"
import { lookupAccount } from "../stellar.js"
import { fund } from "./index.js"
import { spendableFrom } from "./spend.js"
import { FundUnavailable, type InvokeNote } from "./types.js"

/**
 * Putting idle money to work, without asking.
 *
 * CONTEXT.md is explicit that there is no invest button, so this runs on its
 * own. That raises a fair question: everything that signs is supposed to sit
 * behind the PIN, and this signs without one. The reason it is allowed is
 * narrow and worth writing down rather than discovering later.
 *
 * The PIN gates money leaving the person's control. A deposit here does not:
 * the fund contract will only pay out to the account that paid in, so the only
 * thing that can redeem these shares is the same key, and taking them back out
 * needs nothing. Nobody else can move them, and no grant would make this safer.
 * A payment, by contrast, is final and goes to somebody else, so that keeps its
 * gate.
 *
 * Two rules keep it from being annoying or expensive:
 *
 * - A float stays in cash. An account with everything earning cannot pay a
 *   transaction fee, and on Stellar it cannot even stay open.
 * - Nothing under the minimum moves at all, so small change does not pay a fee
 *   to earn a fraction of a cent.
 *
 * Right now this is called when the balance is read. Step 6, the arrival
 * router, is what will call it the moment money actually lands, which is what
 * "deposit on arrival" means in full.
 */

/** Cash kept back for fees and the account's own reserve. */
export const FLOAT = 2
/** Below this a deposit costs more in fees than it earns. */
export const MINIMUM = 1

export type Sweep =
	| { moved: false; why: "nothing-idle" | "fund-unavailable" | "too-small"; idle: string }
	| { moved: true; amount: string; hash: string }

export async function sweepIdle(
	account: ChainAccount,
	note: Omit<InvokeNote, "action">,
): Promise<Sweep> {
	const onChain = await lookupAccount(account.publicKey, account.network)
	const idle = spendableFrom(onChain.balances) - FLOAT

	if (idle <= 0) return { moved: false, why: "nothing-idle", idle: "0" }
	if (idle < MINIMUM) return { moved: false, why: "too-small", idle: idle.toFixed(7) }

	/* Round down, so the float is never eaten by the seventh decimal place. */
	const amount = (Math.floor(idle * 1e7) / 1e7).toFixed(7)
	try {
		const hash = await fund().deposit(account, amount, { ...note, action: "fund.deposit" })
		return { moved: true, amount, hash }
	} catch (error) {
		if (error instanceof FundUnavailable) {
			return { moved: false, why: "fund-unavailable", idle: idle.toFixed(7) }
		}
		throw error
	}
}
