import type { Network } from "../custody/types.js"
import { setting } from "../lib/setting.js"

/**
 * Where the three contracts live.
 *
 * Deployed from `app/contracts/` on 2026-12-15 and read back off the ledger
 * by `/debug` at the time, which is why these are written down rather than
 * discovered: a contract id is not derivable, and a wrong one fails as an
 * empty answer rather than an error.
 *
 * Mainnet is null everywhere on purpose. Nothing here has been audited and
 * `SECURITY.md` section 7 says not to put an unaudited contract in front of
 * real money, so there is no address to accidentally point at.
 */

export type ContractName = "leash" | "pledge" | "split"

export const CONTRACTS: Record<ContractName, Record<Network, string | null>> = {
	leash: {
		testnet:
			setting("LEASH_CONTRACT_ID") ??
			"CAIZV56WESZPYOBYCAE4736LZJ72NUK6SASULGM6J467CZZCYFGDUYLK",
		mainnet: null,
	},
	pledge: {
		testnet:
			setting("PLEDGE_CONTRACT_ID") ??
			"CAYSDT54HGL4LWOVECQ2HT2TANCWUDXJDRRCSVL5EN7OUYNHHUJP3UNK",
		mainnet: null,
	},
	split: {
		testnet:
			setting("SPLIT_CONTRACT_ID") ??
			"CBBN64WD22RFQZD77EMLLMJQFMV7HO4U4Z5JG6M5A34GDPMRPQFVDYMJ",
		mainnet: null,
	},
}

/**
 * The asset all three move.
 *
 * Every one of these contracts takes a token address, because a contract
 * that hardcoded one would be useless the day Rinde holds something else.
 * On testnet that is the native XLM Stellar Asset Contract, which is a real
 * SEP-41 token the contracts can call like any other.
 */
export const TOKEN: Record<Network, string | null> = {
	testnet:
		setting("TOKEN_CONTRACT_ID") ??
		"CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
	mainnet: null,
}

export class ContractNotHere extends Error {}

export function contractId(name: ContractName, network: Network): string {
	const id = CONTRACTS[name][network]
	if (!id) {
		throw new ContractNotHere(
			`${name} is not deployed on ${network}. It is unaudited, so there is no mainnet address.`,
		)
	}
	return id
}

/**
 * A leash, pledge or split written against somebody else's token.
 *
 * All three contracts take the token as an argument, and calling a token is
 * running its code. A hostile one can move the caller's real balance under the
 * very signature that was meant to settle a dinner bill. So Rinde signs only
 * for the token it knows, whoever wrote the entry.
 */
export class StrangeToken extends Error {
	constructor() {
		super("That uses a token Rinde does not know, so it will not sign it.")
	}
}

export function isKnownToken(token: string, network: Network): boolean {
	return token === TOKEN[network]
}

export function requireKnownToken(token: string, network: Network) {
	if (!isKnownToken(token, network)) throw new StrangeToken()
}

export function tokenId(network: Network): string {
	const id = TOKEN[network]
	if (!id) throw new ContractNotHere(`No token is configured on ${network}.`)
	return id
}
