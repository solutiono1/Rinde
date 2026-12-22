import type { ChainAccount } from "../chain-accounts.js"
import { lookupAccount } from "../stellar.js"
import { fund } from "./index.js"
import { FundUnavailable, type InvokeNote } from "./types.js"

/**
 * Redeeming only what a payment needs.
 *
 * This is the part of the productive balance that CONTEXT.md actually locked:
 * money works by itself, and the instant somebody spends, exactly the amount
 * being spent comes back out. Not the whole position. Not a round number. The
 * shortfall, to the stroop, so everything else never stops earning.
 *
 * It sits in front of the payment rather than inside it, because a payment that
 * cannot be funded should fail before a transaction is built, and because the
 * redemption is its own ledger entry with its own line in the signing log.
 */

/**
 * What Stellar will not let an account spend.
 *
 * The base reserve is 0.5 XLM and an account owes two of them, plus one per
 * subentry such as a trustline. On top of that a transaction costs a fee. A
 * payment that ignores this gets `tx_insufficient_balance` from Horizon, which
 * is a worse way to find out.
 *
 * Held as a constant with the arithmetic written down, because a magic 1.5
 * here is exactly the kind of number that is wrong later and nobody notices.
 */
const BASE_RESERVE = 0.5
const BASE_ENTRIES = 2
/** Enough for this payment and a redemption before it. */
const FEE_HEADROOM = 0.01

/**
 * What a Soroban contract call costs the account that signs it.
 *
 * A classic payment costs a ten-thousandth of a stroop, and FEE_HEADROOM
 * covers that with room to spare. A contract call is nothing like it. A
 * deposit into the fund simulates at around 14 XLM on testnet, and one whose
 * accrual had gone a week without being touched charged 3262 XLM.
 *
 * The sweep used to hold back the base reserve and the float and nothing else,
 * about three XLM, then hand everything above it to a contract call costing
 * far more than that. The account could not pay for the very transaction that
 * moved its money, so the token contract refused it with "resulting balance is
 * not within the allowed range" and no deposit ever landed.
 *
 * Sized for testnet, where these fees are measured. Mainnet resource fees are
 * far smaller, so this is worth measuring again before it goes there.
 */
export const INVOKE_HEADROOM = 100

export function spendableFrom(balances: { asset: string; amount: string }[], subentries = 0) {
	const native = balances.find((entry) => entry.asset === "XLM")
	if (!native) return 0
	const reserve = BASE_RESERVE * (BASE_ENTRIES + subentries) + FEE_HEADROOM
	return Math.max(0, Number(native.amount) - reserve)
}

export type Cover =
	| { ok: true; redeemed: string | null; hash: string | null }
	| { ok: false; short: string; earning: string }

/**
 * Makes sure an amount is actually spendable, redeeming the gap if there is one.
 *
 * Returns `redeemed: null` when there was nothing to do, which is the common
 * case for a small payment out of a balance that is partly cash. Nobody is
 * asked to press anything either way.
 */
export async function coverPayment(
	account: ChainAccount,
	amount: string,
	note: Omit<InvokeNote, "action">,
): Promise<Cover> {
	const wanted = Number(amount)
	const onChain = await lookupAccount(account.publicKey, account.network)
	const cash = spendableFrom(onChain.balances)
	if (cash >= wanted) return { ok: true, redeemed: null, hash: null }

	const short = wanted - cash
	const productive = fund()

	let earning = 0
	try {
		earning = Number((await productive.position(account)).shares)
	} catch (error) {
		if (error instanceof FundUnavailable) {
			return { ok: false, short: short.toFixed(7), earning: "0" }
		}
		throw error
	}

	if (earning < short) {
		return { ok: false, short: short.toFixed(7), earning: earning.toFixed(7) }
	}

	/* Round the redemption up to the stroop so a rounding error cannot leave
	   the payment one unit short and send us round this loop twice. */
	const redeemed = (Math.ceil(short * 1e7) / 1e7).toFixed(7)
	const hash = await productive.redeem(account, redeemed, {
		...note,
		action: "fund.redeem",
	})
	return { ok: true, redeemed, hash }
}
