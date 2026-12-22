import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { fromStroops, invoke, read, toStroops } from "../soroban.js"
import { FundUnavailable, type Fund, type FundPosition, type FundRates, type InvokeNote } from "./types.js"
import { setting } from "../lib/setting.js"

/**
 * The testnet stand-in, backed by the `rinde-fund` contract.
 *
 * Same calls as the real thing, same mechanics, none of the substance: stable
 * share price, yield accrued by the second, and a pot the admin topped up
 * instead of a portfolio of Treasury bills. `app/contracts/rinde-fund/src/lib.rs`
 * says so at the top of the file, and this class says so in `describe()`,
 * because the person whose balance it is should be told.
 *
 * It exists so the productive balance can be demonstrated end to end on
 * testnet. It is not a fund, it is not BENJI, and it never runs on mainnet.
 */

/** Deployed to testnet on 2026-12-15. One place, matching `app/scaffold.yml`. */
export const FUND_CONTRACT: Record<Network, string | null> = {
	testnet:
		setting("FUND_CONTRACT_ID") ??
		"CDCT33FTZ6L4LRUEHG6MAKNCPQSDTJ4TQQO6CQ4SX4WUEUHYPH6SMEXR",
	mainnet: null,
}

type RawPosition = {
	shares: bigint
	pending: bigint
	net_bps: number
	since: bigint
}

export class DemoFund implements Fund {
	readonly name = "rinde-fund-testnet"
	readonly configured = true
	/* Testnet has no USDC worth using, so the stand-in holds XLM. Mainnet
	   settles in USDC, which is what CONTEXT.md locked. */
	readonly asset = "XLM"

	private id(network: Network): string {
		const id = FUND_CONTRACT[network]
		if (!id) {
			throw new FundUnavailable(
				"The testnet fund does not exist on mainnet, and BENJI is not wired up yet.",
			)
		}
		return id
	}

	describe() {
		return "A stand-in for BENJI, on testnet. Same mechanics, no fund behind it, and the yield is topped up by hand."
	}

	async rates(network: Network): Promise<FundRates> {
		const id = this.id(network)
		const [grossBps, spreadBps] = await Promise.all([
			read<number>(network, id, "gross_bps"),
			read<number>(network, id, "spread_bps"),
		])
		return { grossBps, spreadBps, netBps: grossBps - spreadBps }
	}

	async position(account: ChainAccount): Promise<FundPosition> {
		const id = this.id(account.network)
		const [raw, rates] = await Promise.all([
			read<RawPosition>(account.network, id, "position", [
				{ address: account.publicKey },
			]),
			this.rates(account.network),
		])
		return {
			...rates,
			shares: fromStroops(raw.shares),
			pending: fromStroops(raw.pending),
			since: raw.since > 0n ? Number(raw.since) : null,
		}
	}

	async deposit(account: ChainAccount, amount: string, note: InvokeNote) {
		return invoke(
			account,
			this.id(account.network),
			"deposit",
			[{ address: account.publicKey }, { i128: toStroops(amount) }],
			note,
		)
	}

	async redeem(account: ChainAccount, amount: string, note: InvokeNote) {
		return invoke(
			account,
			this.id(account.network),
			"redeem",
			[{ address: account.publicKey }, { i128: toStroops(amount) }],
			note,
		)
	}
}

/** What the contract's own error numbers mean, for a sentence on screen. */
export const FUND_REFUSALS: Record<number, string> = {
	1: "Enter an amount above zero.",
	2: "You do not have that much earning yet.",
	3: "The fund cannot pay that out right now. Try again shortly.",
	4: "That rate is not allowed.",
	5: "That spread is not allowed.",
}
