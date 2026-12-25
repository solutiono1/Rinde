import { env } from "../env.js"
import type { Network } from "../custody/types.js"
import { BenjiFund } from "./benji.js"
import { BlendFund } from "./blend.js"
import { DemoFund } from "./demo.js"
import type { Borrowable, Fund } from "./types.js"

/**
 * Where an idle balance goes to work.
 *
 * Three venues, because one was never enough and pretending otherwise is how a
 * build hits a wall the week before it matters.
 *
 * Blend is the real one. It is a lending pool, it is live on testnet and on
 * mainnet, and it lets anybody supply without asking. BENJI is the fund
 * everyone wants and it is gated: its issuer authorizes every trustline and it
 * has no testnet at all. The stand-in is a contract of ours that behaves like
 * a fund so the fund-shaped path has something to run against.
 *
 * The default is Blend everywhere, because borrowing against a balance to spend
 * it needs a pool that lends, and the stand-in cannot. Testnet Blend has rough
 * edges: its XLM reserve runs nearly fully lent, so it quotes hundreds of
 * percent a year and can refuse a withdrawal until somebody repays. The screen
 * shows the pool's own rate and says it is testnet. The stand-in is still there
 * for working on the fund-shaped path, and only when it is asked for by name.
 *
 * One decision, made once, printed at boot, so nobody reading a balance has to
 * guess which it was.
 */

export type VenueKey = "blend" | "benji" | "rinde-fund"

const DEFAULT: Record<Network, VenueKey> = {
	testnet: "blend",
	mainnet: "blend",
}

function build(key: VenueKey, network: Network): Fund {
	if (key === "blend") return new BlendFund(network)
	if (key === "benji") return new BenjiFund()
	return new DemoFund()
}

/** Which venue is in use. `FUND_VENUE` overrides, so a demo can switch. */
export function venueKey(network: Network = env.network): VenueKey {
	const asked = process.env.FUND_VENUE
	if (asked === "blend" || asked === "benji" || asked === "rinde-fund") return asked
	return DEFAULT[network]
}

let chosen: Fund | null = null

export function fund(): Fund {
	if (chosen) return chosen
	chosen = build(venueKey(), env.network)
	return chosen
}

/** For tests that want a clean choice. */
export function resetFund() {
	chosen = null
}

export type VenueCard = {
	key: VenueKey
	label: string
	/** What kind of thing it is. A pool is not a fund and the screen says so. */
	kind: string
	asset: string
	/** True when money could actually go there on this network today. */
	configured: boolean
	active: boolean
	note: string
}

const LABEL: Record<VenueKey, string> = {
	blend: "Blend",
	benji: "BENJI",
	"rinde-fund": "Rinde stand-in",
}

const KIND: Record<VenueKey, string> = {
	blend: "Lending pool",
	benji: "Money market fund",
	"rinde-fund": "Testnet stand-in",
}

/**
 * Every venue Rinde knows about, with the truth about each one.
 *
 * The Earn screen lists all of them rather than only the one in use, because
 * "where your money earns" is a question about the shape of the whole thing,
 * and a single row hides that two of the three cannot take money today.
 */
export function venues(network: Network = env.network): VenueCard[] {
	const current = venueKey(network)
	const order: VenueKey[] = ["blend", "benji", "rinde-fund"]

	return order
		.filter((key) => key !== "rinde-fund" || network === "testnet")
		.map((key) => {
			const venue = build(key, network)
			return {
				key,
				label: LABEL[key],
				kind: KIND[key],
				asset: venue.asset,
				configured: venue.configured,
				active: key === current,
				note: venue.describe(),
			}
		})
}

export * from "./types.js"
export { BENJI_ISSUER, BENJI_CODE, BENJI_TODO } from "./benji.js"
export { BLEND_POOL, BLEND_RESERVE, BLEND_TODO, BLEND_REFUSALS } from "./blend.js"
export { FUND_REFUSALS, FUND_CONTRACT } from "./demo.js"

/**
 * The venue, if it can lend against a position rather than only sell it.
 *
 * Not every venue can. The testnet stand-in holds a balance and nothing more,
 * and BENJI is a fund share with no lending market behind it. Callers get null
 * and say so, rather than offering a loan that cannot be drawn.
 */
export function borrowable(): Borrowable | null {
	const venue = fund() as Partial<Borrowable>
	if (typeof venue.loan !== "function") return null
	if (typeof venue.borrow !== "function") return null
	if (typeof venue.repay !== "function") return null
	return venue as Borrowable
}
