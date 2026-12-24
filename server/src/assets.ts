/**
 * The asset Rinde settles in, besides the native one.
 *
 * There is one of these because three parts of the system have to agree on
 * it and must not each carry their own copy: the lending market draws a loan
 * in it, a payment sends it, and a trustline is opened for it. Two copies
 * that drift is how an account ends up with a trustline to one USDC and a
 * loan paid out in another.
 *
 * The issuer is pinned, and it was read off the token contract with `name`
 * rather than matched on the asset code, because anybody can issue an asset
 * called USDC and a code on its own proves nothing.
 */

import { setting } from "./lib/setting.js"
import type { Network } from "./custody/types.js"

export type StableAsset = {
	code: string
	issuer: string
	/** The Soroban token contract, which is how the lending market sees it. */
	contract: string
}

export const STABLE: Record<Network, StableAsset | null> = {
	testnet: {
		code: "USDC",
		issuer:
			setting("STABLE_ISSUER") ??
			"GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
		contract:
			setting("STABLE_CONTRACT") ??
			"CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU",
	},
	/* Circle's own USDC, left unset until it is checked against a mainnet
	   deployment rather than carried over from memory. */
	mainnet: null,
}

/** Every asset code a payment may carry. */
export const ASSET_CODES = ["XLM", "USDC"] as const
export type AssetCode = (typeof ASSET_CODES)[number]

export function isAssetCode(value: string): value is AssetCode {
	return (ASSET_CODES as readonly string[]).includes(value)
}
