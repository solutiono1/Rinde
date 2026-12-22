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
