import { env } from "../env.js"
import { LocalCustodian } from "./local.js"
import { TurnkeyCustodian, turnkeyConfigured } from "./turnkey.js"
import type { Custodian } from "./types.js"

/**
 * Which custodian is holding the keys.
 *
 * One decision, made once at boot, printed in the log so nobody has to guess
 * what is behind a signature. Turnkey when it exists and is configured, the
 * local development custodian otherwise, and nothing at all on mainnet until
 * Turnkey is real.
 *
 * The line is the network, not NODE_ENV. A deployed testnet build is still
 * test money and the local custodian is honest about what it is; real money
 * is what it must never touch, deployed or not.
 */

let chosen: Custodian | null = null

export function custodian(): Custodian {
	if (chosen) return chosen

	if (turnkeyConfigured()) {
		chosen = new TurnkeyCustodian()
		return chosen
	}

	if (env.network === "mainnet") {
		throw new Error(
			"No custodian on mainnet. Turnkey is not configured and the local custodian will not run there.",
		)
	}

	chosen = new LocalCustodian()
	return chosen
}

/** For tests that want a clean choice. */
export function resetCustodian() {
	chosen = null
}

export * from "./types.js"
