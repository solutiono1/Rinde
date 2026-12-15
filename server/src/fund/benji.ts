import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { FundUnavailable, type Fund, type FundPosition, type FundRates } from "./types.js"

/**
 * BENJI, which is real, and which this code cannot reach yet.
 *
 * Franklin Templeton's on-chain U.S. Government Money Fund (FOBXX) is issued on
 * Stellar as BENJI, one token to one share. That is checked, not remembered:
 * the issuer below is the one listed in Franklin Templeton's own SEP-1 file at
 * https://www.franklintempleton.com/.well-known/stellar.toml, and their entry
 * says plainly "1 BENJI token corresponds to 1 share of the fund" with
 * redemption instructions of "Use the Benji app to buy and sell BENJI".
 *
 * Three facts decide that this class refuses rather than works.
 *
 * 1. The issuer account has `auth_required`, `auth_revocable` and
 *    `auth_clawback_enabled` set on mainnet. A trustline to BENJI does nothing
 *    until Franklin Templeton authorizes it, can be switched off again, and the
 *    tokens can be pulled back. There is no permissionless path in. Anyone who
 *    says otherwise has not read the flags.
 *
 * 2. BENJI does not exist on testnet. The same public key exists there as an
 *    empty friendbotted account with no home domain and no asset. There is
 *    nothing to integrate against before mainnet.
 *
 * 3. Sixty-five different mainnet issuers use the asset code BENJI, with home
 *    domains like `franklintempleton.hqlumens.com` and `dtcc.trade`. Exactly
 *    one of them is Franklin Templeton. So the code is never matched on its
 *    own; the issuer is pinned, always, and that is why it is a constant here
 *    rather than configuration.
 *
 * What is missing is not code. It is an onboarded relationship with Franklin
 * Templeton, a mainnet deployment, and an authorized trustline. Until those
 * exist this class is a wall with the reasons written on it, and the testnet
 * stand-in in `demo.ts` is what runs.
 */

/** Checked against Franklin Templeton's own stellar.toml on 2026-12-15. */
export const BENJI_ISSUER = "GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5"
export const BENJI_CODE = "BENJI"
export const BENJI_HOME_DOMAIN = "www.franklintempleton.com"

/** What has to be true before this class can stop refusing. */
export const BENJI_TODO = [
	"An onboarded relationship with Franklin Templeton, because the issuer sets auth_required and no trustline works without their authorization.",
	"A mainnet deployment. BENJI is not on testnet and no stand-in of ours is BENJI.",
	"An authorized trustline per Rinde account, with the issuer pinned to the address above and never matched on the asset code.",
	"A redemption path that holds up when auth_revocable or clawback is used, because both flags are set.",
	"A disclosure on screen saying whose fund it is, that it is a money market fund, and that the yield is the fund's and not Rinde's.",
	"Whatever Franklin Templeton's own terms require of an app holding BENJI for other people, read from their documents and not assumed.",
]

const WHY =
	"BENJI is a real Franklin Templeton fund on Stellar mainnet. Its issuer requires every trustline to be authorized, and it does not exist on testnet, so Rinde cannot hold it yet."

export class BenjiFund implements Fund {
	readonly name = "benji"
	readonly configured = false
	readonly asset = BENJI_CODE

	describe() {
		return WHY
	}

	async rates(_network: Network): Promise<FundRates> {
		throw new FundUnavailable(WHY)
	}

	async position(_account: ChainAccount): Promise<FundPosition> {
		throw new FundUnavailable(WHY)
	}

	async deposit(): Promise<string> {
		throw new FundUnavailable(WHY)
	}

	async redeem(): Promise<string> {
		throw new FundUnavailable(WHY)
	}
}

/** True once there is something to talk to. There is not. */
export function benjiReachable(network: Network) {
	return network === "mainnet" && false
}
