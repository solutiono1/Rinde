import { env } from "../env.js"
import { BenjiFund } from "./benji.js"
import { DemoFund } from "./demo.js"
import type { Fund } from "./types.js"

/**
 * Where an idle balance goes to work.
 *
 * On mainnet that is BENJI, which refuses until there is a relationship with
 * Franklin Templeton and an authorized trustline. On testnet it is the
 * stand-in contract. One decision, made once, printed at boot, so nobody
 * reading a balance has to guess which it was.
 */

let chosen: Fund | null = null

export function fund(): Fund {
	if (chosen) return chosen
	chosen = env.network === "mainnet" ? new BenjiFund() : new DemoFund()
	return chosen
}

/** For tests that want a clean choice. */
export function resetFund() {
	chosen = null
}

export * from "./types.js"
export { BENJI_ISSUER, BENJI_CODE, BENJI_TODO } from "./benji.js"
export { FUND_REFUSALS, FUND_CONTRACT } from "./demo.js"
