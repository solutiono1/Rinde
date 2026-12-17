import { chainInfo } from "../chains.js"
import type { Chain, Network } from "../custody/types.js"

/**
 * The corridor that carries dollars to Stellar.
 *
 * CONTEXT.md locked liquidate-then-bridge: whatever lands on a source chain
 * is turned into a stablecoin there, and only the stablecoin crosses. That
 * keeps Rinde holding cash across chains and never a security, which is the
 * whole legal argument. This file is the "and only the stablecoin crosses"
 * half.
 *
 * The corridor is Circle's CCTP, and that choice is checked rather than
 * assumed. Stellar is CCTP domain 27, it is a supported destination, and
 * Circle publishes testnet contracts for it. The addresses below are from
 * Circle's own contract pages, read on 2026-12-17.
 *
 * Why CCTP and not a bridge: CCTP burns on one chain and mints on the other,
 * so there is no wrapped asset and no bridge's own solvency between a person
 * and their money. What lands on Stellar is Circle's USDC, the same USDC a
 * bank would send.
 *
 * What is NOT here is the signing. Burning on Base means a transaction signed
 * by the key on that Base address, and the custodian can hold such a key but
 * nothing yet builds that transaction. `CCTP_TODO` is that work, named rather
 * than implied, and `router.ts` stops a job at `blocked` with the reason on it
 * rather than pretending a leg ran.
 */

export const CCTP_DOMAINS: Record<Chain, number> = {
	ethereum: 0,
	solana: 5,
	base: 6,
	polygon: 7,
	stellar: 27,
}

/**
 * Circle's testnet contracts.
 *
 * Every EVM testnet shares one deployment address per contract, which looks
 * like a copy and paste error and is not: Circle deploys CCTP v2 to the same
 * address on each EVM chain on purpose.
 */
export const CCTP_TESTNET = {
	evm: {
		tokenMessenger: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
		messageTransmitter: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
	},
	solana: {
		tokenMessengerMinter: "CCTPV2vPZJS2u2BBsUoscuikbYjnpFmbFsvVuJdgUMQe",
		messageTransmitter: "CCTPV2Sm4AdWt5296sk4P66VBZ7bEhcARwFaaS9YPbeC",
	},
	stellar: {
		tokenMessengerMinter: "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
		messageTransmitter: "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
		forwarder: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
	},
} as const

/**
 * Circle's attestation service. Both hosts were called and both answered.
 *
 * A burn is not spendable on the far side until Circle signs it, so this is
 * the wait a person sees as "on its way" and it is somebody else's service,
 * not ours.
 */
export const IRIS: Record<Network, string> = {
	testnet: "https://iris-api-sandbox.circle.com",
	mainnet: "https://iris-api.circle.com",
}

/** What has to be built before a job can cross on its own. */
export const CCTP_TODO = [
	"A signer for each source chain. The custodian makes the keys and holds them; nothing yet builds or signs a transaction on Base, Ethereum, Polygon or Solana.",
	"Gas on the source chain. A burn is a transaction, and an address holding only USDC cannot pay for one, so Rinde has to fund the door or sponsor the call.",
	"The liquidation leg. CONTEXT.md says anything that is not already a stablecoin is sold on its own chain first, which needs a DEX aggregator per chain and a slippage rule somebody has signed off on.",
	"Polling Circle for the attestation and handing it to Stellar's MessageTransmitter, with a retry that survives this process dying mid-wait.",
	"A rule for a burn that attests but never mints, because that is the failure where somebody's money is real and in neither place.",
	"Mainnet contract ids, read off Circle's mainnet pages rather than carried over from testnet.",
]

export function corridor(chain: Chain) {
	return {
		from: chainInfo(chain).label,
		fromDomain: CCTP_DOMAINS[chain],
		to: "Stellar",
		toDomain: CCTP_DOMAINS.stellar,
	}
}
