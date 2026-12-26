import type { ChainAccount } from "../chain-accounts.js"
import { lookupAccount } from "../stellar.js"
import { recordFlow } from "./flows.js"
import { fund, venueKey } from "./index.js"
import { fundSettings, type FundSettings } from "./settings.js"
import { invokeHeadroom, spendableFrom } from "./spend.js"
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
 * Both of those numbers belong to the person now rather than to this file.
 * `settings.ts` holds them, with step 5's values as the defaults, so an
 * account that has never opened the setting behaves exactly as it did.
 *
 * Who calls this: the arrival router, the moment money lands, which is what
 * "deposit on arrival" means in full. A cron sweeps behind it for anything the
 * router missed, and the balance screen sweeps too, because a person looking
 * at their own money is the one moment it must already be right.
 */

export type Sweep =
	| { moved: false; why: "nothing-idle" | "fund-unavailable" | "too-small"; idle: string }
	| { moved: true; amount: string; hash: string }

export async function sweepIdle(
	account: ChainAccount,
	note: Omit<InvokeNote, "action">,
	/* The cron has already read these for its whole batch, so it passes them
	   in rather than making this read the same row once per account. */
	preloaded?: FundSettings,
): Promise<Sweep> {
	const settings = preloaded ?? (await fundSettings(account.accountId))
	const onChain = await lookupAccount(account.publicKey, account.network)
	/* The headroom comes off before the float, because it is not the person's
	   money to keep back: it is what the deposit transaction itself will cost. */
	const idle = spendableFrom(onChain.balances) - invokeHeadroom() - settings.float

	if (idle <= 0) return { moved: false, why: "nothing-idle", idle: "0" }
	if (idle < settings.minimum) {
		return { moved: false, why: "too-small", idle: idle.toFixed(7) }
	}

	/* Round down, so the float is never eaten by the seventh decimal place. */
	const amount = (Math.floor(idle * 1e7) / 1e7).toFixed(7)
	try {
		const hash = await fund().deposit(account, amount, { ...note, action: "fund.deposit" })
		await recordFlow({
			accountId: account.accountId,
			network: account.network,
			venue: venueKey(account.network),
			direction: "in",
			amount,
			hash,
		})
		return { moved: true, amount, hash }
	} catch (error) {
		if (error instanceof FundUnavailable) {
			return { moved: false, why: "fund-unavailable", idle: idle.toFixed(7) }
		}
		throw error
	}
}
