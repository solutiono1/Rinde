/**
 * The productive balance, from the rest of the system's point of view.
 *
 * CONTEXT.md decided this: money that arrives goes to work by itself, there is
 * no invest button, and the instant somebody spends, exactly the amount being
 * spent comes back out and the rest keeps earning. This interface is the shape
 * of that, and nothing above it knows whether the yield is coming from
 * Franklin Templeton or from a testnet stand-in.
 *
 * The split matters because one of those is real and the other is not, and the
 * code has to be able to say which.
 */

import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"

export type FundRates = {
	/** What the fund earns, in basis points a year. */
	grossBps: number
	/** Rinde's cut of that. On screen, not buried. */
	spreadBps: number
	/** What the holder actually earns. */
	netBps: number
}

export type FundPosition = FundRates & {
	/** Everything held, accrual included, as a decimal string. */
	shares: string
	/** What has accrued since the position was last written down. */
	pending: string
	/** When it was last written down, as a unix second. Null when never. */
	since: number | null
}

export type InvokeNote = {
	action: string
	ip?: string | null
	userAgent?: string | null
}

export interface Fund {
	/** A short name, stored on rows and shown in the console. */
	readonly name: string
	/** False when the fund cannot actually be used, so callers can say so. */
	readonly configured: boolean
	/** What the balance is held in. */
	readonly asset: string
	/** One sentence for a human about where their money is. */
	describe(): string
	rates(network: Network): Promise<FundRates>
	position(account: ChainAccount): Promise<FundPosition>
	/** Puts an amount to work. Returns the transaction hash. */
	deposit(account: ChainAccount, amount: string, note: InvokeNote): Promise<string>
	/** Takes an amount back out, and only that amount. */
	redeem(account: ChainAccount, amount: string, note: InvokeNote): Promise<string>
}

/**
 * A loan drawn against the productive balance.
 *
 * The thesis this came from is that spending should not mean selling: the
 * position stays, a stable asset is borrowed against it, and that is what
 * leaves. Every number here is a decimal string in the asset it names, so
 * nothing above has to know the venue's scaling.
 */
export type FundLoan = {
	/** What is owed, in the borrowed asset, interest included. */
	debt: string
	/** What the position is worth, in the borrowed asset. */
	collateral: string
	/** What could still be drawn right now, after Rinde's own cap. */
	borrowable: string
	/**
	 * How much of the position can leave without breaching the cap, in the
	 * position's own asset. A loan is secured on the collateral, so taking
	 * the collateral out from under it is how a person gets liquidated.
	 */
	redeemable: string
	/** Debt over collateral, as a fraction. Zero when nothing is owed. */
	ltv: number
	/** The fraction Rinde refuses above. */
	maxLtv: number
	/** What the loan costs, in basis points a year. */
	rateBps: number
	/** What the loan is drawn in. */
	asset: string
}

/** A fund that can lend against a position instead of selling it. */
export interface Borrowable {
	loan(account: ChainAccount): Promise<FundLoan>
	borrow(account: ChainAccount, amount: string, note: InvokeNote): Promise<string>
	/** An amount, or "all" to clear it including the interest still ticking. */
	repay(account: ChainAccount, amount: string | "all", note: InvokeNote): Promise<string>
}

export class FundUnavailable extends Error {}

/**
 * The venue would not do it, and Rinde worked that out before asking.
 *
 * Some venues do not refuse. Blend's withdrawal takes whatever is there when
 * you ask for more than you hold, which is not dangerous, but it would have
 * Rinde report a redemption of a number nobody could have redeemed. So the
 * check happens here, and this is what it throws.
 */
export class FundRefused extends Error {}
