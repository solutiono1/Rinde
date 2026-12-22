import type { Chain, Network } from "./custody/types.js"
import { setting } from "./lib/setting.js"

/**
 * The chains money can arrive from, and the facts about each one.
 *
 * Every address and every id in this file was read off the chain or off the
 * issuer's own documentation on 2026-12-17, not recalled. The USDC contracts
 * were checked by calling `symbol()` and `decimals()` on each one; the CCTP
 * ids come from Circle's own contract pages; the Stellar native asset is the
 * canonical SAC. A constant that nobody verified is a bug with a long fuse,
 * and this file is where they would all live, so none of them is a guess.
 */

export type ChainKind = "stellar" | "evm" | "solana"

export type ChainInfo = {
	key: Chain
	label: string
	kind: ChainKind
	/** How many decimal places the chain's stablecoin carries. */
	decimals: number
	/** Circle's CCTP domain, which is how a transfer names its destination. */
	cctpDomain: number
	rpc: Record<Network, string | null>
	/** The stablecoin that actually crosses. Null where none is wired. */
	stablecoin: Record<Network, string | null>
	explorer: Record<Network, string | null>
}

/* Public endpoints, so a clone of this repository works without an API key.
   A deployment overrides each one, because a public RPC rate limits and goes
   down, and an arrival that was missed because of that is a real failure. */
const RPC = {
	ethereum: setting("ETHEREUM_RPC") ?? "https://ethereum-sepolia-rpc.publicnode.com",
	base: setting("BASE_RPC") ?? "https://sepolia.base.org",
	polygon: setting("POLYGON_RPC") ?? "https://polygon-amoy-bor-rpc.publicnode.com",
	arbitrum: setting("ARBITRUM_RPC") ?? "https://sepolia-rollup.arbitrum.io/rpc",
	avalanche: setting("AVALANCHE_RPC") ?? "https://api.avax-test.network/ext/bc/C/rpc",
	solana: setting("SOLANA_RPC") ?? "https://api.devnet.solana.com",
}

export const CHAINS: Record<Chain, ChainInfo> = {
	stellar: {
		key: "stellar",
		label: "Stellar",
		kind: "stellar",
		decimals: 7,
		cctpDomain: 27,
		rpc: {
			testnet: "https://horizon-testnet.stellar.org",
			mainnet: "https://horizon.stellar.org",
		},
		stablecoin: {
			/* Testnet settles in native XLM, because testnet USDC on Stellar is
			   issued by whoever felt like it. Mainnet is Circle's USDC. */
			testnet: null,
			mainnet: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
		},
		explorer: {
			testnet: "https://stellar.expert/explorer/testnet",
			mainnet: "https://stellar.expert/explorer/public",
		},
	},

	ethereum: {
		key: "ethereum",
		label: "Ethereum",
		kind: "evm",
		decimals: 6,
		cctpDomain: 0,
		rpc: { testnet: RPC.ethereum, mainnet: setting("ETHEREUM_RPC_MAINNET") ?? null },
		stablecoin: {
			/* Sepolia. symbol() returned USDC and decimals() returned 6. */
			testnet: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
			mainnet: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
		},
		explorer: {
			testnet: "https://sepolia.etherscan.io",
			mainnet: "https://etherscan.io",
		},
	},

	base: {
		key: "base",
		label: "Base",
		kind: "evm",
		decimals: 6,
		cctpDomain: 6,
		rpc: { testnet: RPC.base, mainnet: setting("BASE_RPC_MAINNET") ?? null },
		stablecoin: {
			/* Base Sepolia. symbol() returned USDC and decimals() returned 6. */
			testnet: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
			mainnet: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
		},
		explorer: { testnet: "https://sepolia.basescan.org", mainnet: "https://basescan.org" },
	},

	polygon: {
		key: "polygon",
		label: "Polygon",
		kind: "evm",
		decimals: 6,
		cctpDomain: 7,
		rpc: { testnet: RPC.polygon, mainnet: setting("POLYGON_RPC_MAINNET") ?? null },
		stablecoin: {
			/* Amoy. symbol() returned USDC and decimals() returned 6. */
			testnet: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582",
			mainnet: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
		},
		explorer: { testnet: "https://amoy.polygonscan.com", mainnet: "https://polygonscan.com" },
	},

	solana: {
		key: "solana",
		label: "Solana",
		kind: "solana",
		decimals: 6,
		cctpDomain: 5,
		rpc: { testnet: RPC.solana, mainnet: setting("SOLANA_RPC_MAINNET") ?? null },
		stablecoin: {
			/* Devnet. getTokenSupply returned 6 decimals and a live supply. */
			testnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
			mainnet: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
		},
		explorer: {
			testnet: "https://explorer.solana.com/?cluster=devnet",
			mainnet: "https://explorer.solana.com",
		},
	},

	arbitrum: {
		key: "arbitrum",
		label: "Arbitrum",
		kind: "evm",
		decimals: 6,
		cctpDomain: 3,
		rpc: { testnet: RPC.arbitrum, mainnet: setting("ARBITRUM_RPC_MAINNET") ?? null },
		stablecoin: {
			/* Arbitrum Sepolia, chain id 421614. symbol() returned USDC and
			   decimals() returned 6, both read off the chain on 2026-12-22. */
			testnet: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
			/* Arbitrum One. symbol() returned USDC on mainnet the same day. */
			mainnet: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
		},
		explorer: { testnet: "https://sepolia.arbiscan.io", mainnet: "https://arbiscan.io" },
	},

	avalanche: {
		key: "avalanche",
		label: "Avalanche",
		kind: "evm",
		decimals: 6,
		cctpDomain: 1,
		rpc: { testnet: RPC.avalanche, mainnet: setting("AVALANCHE_RPC_MAINNET") ?? null },
		stablecoin: {
			/* Fuji, chain id 43113. symbol() returned USDC and decimals()
			   returned 6, both read off the chain on 2026-12-22. */
			testnet: "0x5425890298aed601595a70AB815c96711a31Bc65",
			/* C-Chain, from Circle's own contract page. The public mainnet RPC
			   would not answer an eth_call from here, so unlike every other
			   address in this file this one was not confirmed on the chain
			   itself. It is Circle's published address, nothing more. */
			mainnet: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E",
		},
		explorer: { testnet: "https://testnet.snowtrace.io", mainnet: "https://snowtrace.io" },
	},
}

/** Where money can arrive from. Stellar is the destination, not a source. */
export const SOURCE_CHAINS: Chain[] = [
	"solana",
	"base",
	"ethereum",
	"polygon",
	"arbitrum",
	"avalanche",
]

export const ALL_CHAINS: Chain[] = ["stellar", ...SOURCE_CHAINS]

export function chainInfo(chain: Chain): ChainInfo {
	return CHAINS[chain]
}

/** What Stellar holds: seven places, no more. */
export const STELLAR_DECIMALS = 7

/**
 * A chain's smallest unit, as an amount Stellar can actually settle.
 *
 * Every chain counts differently: USDC has six places, an EVM native token
 * has eighteen, Stellar has seven. The job row and everything downstream of
 * it is in Stellar's shape, so the conversion happens here, once, rather than
 * in four watchers that each get it slightly wrong.
 *
 * Extra places are cut, never rounded. Rounding up would write an amount onto
 * the row that is larger than what arrived, and the whole point of the row is
 * that it says what arrived.
 */
export function fromUnits(raw: bigint, decimals: number): string {
	const sign = raw < 0n ? "-" : ""
	const abs = raw < 0n ? -raw : raw
	const scale = 10n ** BigInt(decimals)
	const whole = abs / scale
	const fraction = (abs % scale)
		.toString()
		.padStart(decimals, "0")
		.slice(0, STELLAR_DECIMALS)
		.padEnd(STELLAR_DECIMALS, "0")
	return `${sign}${whole}.${fraction}`
}

/**
 * The same conversion, back the other way.
 *
 * What goes to a chain has to be in that chain's units, and the job row holds
 * Stellar's. For USDC the trip is lossless in both directions: six places
 * widened to seven and narrowed again is the same number, because the seventh
 * place of an amount that came from six is always zero.
 *
 * A chain that counted in more places than Stellar would lose the tail here,
 * which is why this cuts rather than rounds, the same as `fromUnits`. Sending
 * more than arrived is the failure worth preventing; sending a stroop less is
 * not a failure at all.
 */
export function toUnits(amount: string, decimals: number): bigint {
	const negative = amount.trimStart().startsWith("-")
	const [whole = "0", fraction = ""] = amount.replace("-", "").split(".")
	const places = fraction.padEnd(decimals, "0").slice(0, decimals)
	const raw = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(places || "0")
	return negative ? -raw : raw
}
