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
 * Blend is the only venue money is offered. Borrowing against a balance to
 * spend it needs a pool that lends, and the stand-in cannot. Testnet Blend has
 * rough edges: its XLM reserve runs nearly fully lent, so it quotes hundreds of
 * percent a year and can refuse a withdrawal until somebody repays. The screen
 * shows the pool's own rate and says it is testnet.
 *
 * The stand-in is a test double now, not a venue. Its yield comes out of a pot
 * an admin tops up, which is not a yield, and while it refuses to pay what it
 * does not hold, it will still show somebody a number the pot cannot cover. It
 * stays for exercising the fund-shaped path in development, it is never listed
 * as somewhere money can go, and asking for it in production stops the server
 * rather than quietly changing where the money went.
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

export class VenueNotForProduction extends Error {
	constructor(asked: string) {
		super(
			`FUND_VENUE is "${asked}", which is a development stand-in and not a place real money may go. Use "blend".`,
		)
	}
}

/** Which venue is in use. `FUND_VENUE` overrides, so a demo can switch. */
export function venueKey(network: Network = env.network): VenueKey {
	const asked = process.env.FUND_VENUE
	if (asked === "rinde-fund") {
		if (env.production) throw new VenueNotForProduction(asked)
		return asked
	}
	if (asked === "blend" || asked === "benji") return asked
	return DEFAULT[network]
}

/**
 * Says at boot whether the configured venue may be used at all, so a bad
 * setting is a server that will not start rather than one that takes a
 * payment and then explains itself.
 */
export function assertVenue() {
	venueKey()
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
 * The Earn screen lists the real ones rather than only the one in use, because
 * "where your money earns" is a question about the shape of the whole thing,
 * and a single row hides that the fund everybody asks about cannot take money
 * today. The stand-in is not among them: it is a test double, and listing it
 * would offer somebody a place to put money that we would not honour.
 */
export function venues(network: Network = env.network): VenueCard[] {
	const current = venueKey(network)
	const order: VenueKey[] = ["blend", "benji"]

	return order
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
