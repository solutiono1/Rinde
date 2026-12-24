import type { ChainAccount } from "../chain-accounts.js"
import { lookupAccount } from "../stellar.js"
import { borrowable, fund } from "./index.js"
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
const DEFAULT_INVOKE_HEADROOM = 100

/**
 * How much to hold back, in XLM.
 *
 * The default is measured on testnet. Mainnet resource fees are far smaller
 * and this has not been measured there, so rather than invent a number the
 * value is left settable: FUND_INVOKE_HEADROOM overrides it. Holding back too
 * much is the safe direction, since the money stays the person's either way.
 */
export function invokeHeadroom(): number {
	const asked = Number(process.env.FUND_INVOKE_HEADROOM)
	return Number.isFinite(asked) && asked >= 0 ? asked : DEFAULT_INVOKE_HEADROOM
}

/**
 * What can leave the account, with a contract call's fee held back.
 *
 * An account with nothing earning needs no headroom: nothing it is about to
 * do is a contract call, and holding back a hundred XLM from someone who
 * holds a hundred and three would read as the product being broken. One with
 * money in the fund does need it, because the payment that empties its cash
 * is the payment that leaves the redemption unaffordable, and the money is
 * then stuck behind a fee the account cannot pay.
 */
export function spendableCash(
	balances: { asset: string; amount: string }[],
	earning: number,
	subentries = 0,
): number {
	const cash = spendableFrom(balances, subentries)
	if (earning <= 0) return cash
	return Math.max(0, cash - invokeHeadroom())
}

export function spendableFrom(balances: { asset: string; amount: string }[], subentries = 0) {
	const native = balances.find((entry) => entry.asset === "XLM")
	if (!native) return 0
	const reserve = BASE_RESERVE * (BASE_ENTRIES + subentries) + FEE_HEADROOM
	return Math.max(0, Number(native.amount) - reserve)
}

export type Cover =
	| { ok: true; redeemed: string | null; hash: string | null }
	| { ok: false; short: string; earning: string; locked?: string }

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
	const gross = spendableFrom(onChain.balances)

	/* Clears without reading the position when the cash covers the payment
	   even with the headroom held back, which is the common case and saves a
	   call to the venue. Below that the position decides both whether the
	   headroom applies and whether there is anything to redeem. */
	if (gross - invokeHeadroom() >= wanted) {
		return { ok: true, redeemed: null, hash: null }
	}

	const productive = fund()
	let earning = 0
	try {
		earning = Number((await productive.position(account)).shares)
	} catch (error) {
		if (error instanceof FundUnavailable) {
			return { ok: false, short: (wanted - gross).toFixed(7), earning: "0" }
		}
		throw error
	}

	const cash = earning > 0 ? Math.max(0, gross - invokeHeadroom()) : gross
	if (cash >= wanted) return { ok: true, redeemed: null, hash: null }

	const short = wanted - cash

	/* The redemption is itself a contract call and its fee comes out of the
	   same account, so redeeming exactly the shortfall leaves the payment
	   short by that fee. The headroom is redeemed alongside it: anything the
	   fee does not take is swept back out next time. */
	const needed = short + invokeHeadroom()

	/* A loan is secured on the position, so not all of it is the person's to
	   take back: redeeming the collateral out from under a loan is how an
	   ordinary payment turns into a liquidation. What is free comes from the
	   venue, which is the one that knows the prices it will be liquidated on. */
	let free = earning
	const lender = borrowable()
	if (lender) {
		try {
			const state = await lender.loan(account)
			if (Number(state.debt) > 0) free = Number(state.redeemable)
		} catch (error) {
			/* A venue that cannot price the loan right now is not a venue to
			   redeem against on a guess. */
			if (!(error instanceof FundUnavailable)) throw error
			free = 0
		}
	}

	if (free < needed) {
		return {
			ok: false,
			short: needed.toFixed(7),
			earning: earning.toFixed(7),
			...(free < earning ? { locked: (earning - free).toFixed(7) } : {}),
		}
	}

	/* Round the redemption up to the stroop so a rounding error cannot leave
	   the payment one unit short and send us round this loop twice. */
	const redeemed = (Math.ceil(needed * 1e7) / 1e7).toFixed(7)
	const hash = await productive.redeem(account, redeemed, {
		...note,
		action: "fund.redeem",
	})
	return { ok: true, redeemed, hash }
}
