import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { fromStroops, invoke, read, toStroops, type Arg } from "../soroban.js"
import { setting } from "../lib/setting.js"
import {
	FundRefused,
	FundUnavailable,
	type Fund,
	type FundPosition,
	type FundRates,
	type InvokeNote,
} from "./types.js"

/**
 * Blend, which is real, permissionless, and live on both networks today.
 *
 * Every tokenized fund on Stellar is gated. BENJI, YLDS and Spiko all set
 * `auth_required` on the issuer, so a trustline does nothing until the issuer
 * says so, and none of them exists on testnet. USDY does not gate, but its
 * issuer account has never been created on testnet either. That is the whole
 * market, checked issuer by issuer against each one's own SEP-1 file and
 * against Horizon, and it leaves nowhere to point real money on testnet.
 *
 * Blend is the exception. It is a lending pool, not a fund, and anyone can
 * supply to it without asking. The ids below come from Blend's own deployment
 * manifest, and the pool was read directly before this file was written: four
 * reserves, real borrowers against them, interest accruing by the ledger.
 *
 * Two things follow from it being a pool rather than a fund, and both are said
 * on screen rather than buried.
 *
 * The rate is a borrowing rate, so it moves with demand and it can move a lot.
 * The testnet XLM reserve sits above 97% utilization with its rate modifier
 * pinned at the maximum, which prints a yearly rate in the hundreds of
 * percent. That is what a free-money testnet does to a lending curve. It is
 * also why Blend is not the testnet default.
 *
 * And a withdrawal can be refused. Blend will not let utilization go past the
 * reserve's `max_util`, so when a pool is fully lent out the money is still
 * yours and still earning, but it is not available that second. The stand-in
 * fund cannot do that to anybody, which is the other reason it stays the
 * testnet default.
 */

/** From blend-utils' own testnet.contracts.json, read 2026-12-16. */
export const BLEND_POOL: Record<Network, string | null> = {
	testnet:
		setting("BLEND_POOL_ID") ??
		"CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF",
	mainnet: setting("BLEND_POOL_ID_MAINNET") ?? null,
}

/**
 * Which reserve the balance goes into.
 *
 * On testnet that is native XLM, because a Rinde account on testnet holds XLM
 * and nothing else. On mainnet it is USDC, which is what CONTEXT.md locked as
 * the settlement asset, and the id is left unset until there is a mainnet
 * deployment to check it against rather than guessed from memory.
 */
export const BLEND_RESERVE: Record<Network, { id: string; code: string } | null> = {
	testnet: {
		id:
			setting("BLEND_RESERVE_ID") ??
			"CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
		code: "XLM",
	},
	mainnet: null,
}

/** What has to be true before Blend runs on mainnet. */
export const BLEND_TODO = [
	"A mainnet pool id, read from Blend's own mainnet manifest rather than carried over from testnet.",
	"The mainnet USDC reserve id, checked against the Circle issuer and not matched on the asset code.",
	"A rule for what Rinde does when a withdrawal is refused for utilization, because the pool is allowed to say no and the person has to be told something true.",
	"A decision on Rinde's spread. Blend pays into the holder's own position, so there is nothing to skim without a vault contract of ours in between.",
]

/** Blend's request types. Supply and Withdraw only: Rinde never borrows. */
const SUPPLY = 0
const WITHDRAW = 1

const SCALAR_7 = 10_000_000n
const SCALAR_12 = 1_000_000_000_000n

type ReserveConfig = {
	c_factor: number
	decimals: number
	enabled: boolean
	index: number
	l_factor: number
	max_util: number
	r_base: number
	r_one: number
	r_three: number
	r_two: number
	reactivity: number
	supply_cap: bigint
	util: number
}

type ReserveData = {
	b_rate: bigint
	b_supply: bigint
	backstop_credit: bigint
	d_rate: bigint
	d_supply: bigint
	ir_mod: bigint
	last_time: bigint
}

type Reserve = {
	asset: string
	config: ReserveConfig
	data: ReserveData
	scalar: bigint
}

type PoolConfig = {
	bstop_rate: number
	max_positions: number
	min_collateral: bigint
	oracle: string
	status: number
}

/**
 * What an address holds in the pool.
 *
 * Each of the three is a Soroban map keyed by reserve index. The SDK hands a
 * small one back as a plain object with the index stringified, and a large one
 * back as a real Map, so both shapes are read rather than one assumed.
 */
type IndexMap = Map<number, bigint> | Record<string, bigint | string>

type Positions = {
	collateral: IndexMap
	liabilities: IndexMap
	supply: IndexMap
}

function atIndex(map: IndexMap | undefined, index: number): bigint {
	if (!map) return 0n
	const value = map instanceof Map ? map.get(index) : map[String(index)]
	return value === undefined ? 0n : BigInt(value)
}

/**
 * What a borrower pays, a year, as a fraction with seven decimals.
 *
 * This is Blend's own curve, from `pool/src/pool/interest.rs`: three straight
 * segments joined at the reserve's target utilization and at 95%, the whole
 * thing scaled by a rate modifier the pool nudges up or down over time. It is
 * reimplemented here rather than approximated, because a rate on screen that
 * is nearly the pool's rate is a number Rinde made up.
 */
export function borrowRate(config: ReserveConfig, util: bigint, irMod: bigint): bigint {
	const target = BigInt(config.util)
	const rBase = BigInt(config.r_base)
	const rOne = BigInt(config.r_one)
	const rTwo = BigInt(config.r_two)
	const rThree = BigInt(config.r_three)
	const kink = 9_500_000n

	if (util <= target) {
		const scaled = (util * SCALAR_7) / target
		return (((scaled * rOne) / SCALAR_7 + rBase) * irMod) / SCALAR_7
	}
	if (util <= kink) {
		const scaled = ((util - target) * SCALAR_7) / (kink - target)
		const base = (scaled * rTwo) / SCALAR_7 + rOne + rBase
		return (base * irMod) / SCALAR_7
	}
	const scaled = ((util - kink) * SCALAR_7) / 500_000n
	const extra = (scaled * rThree) / SCALAR_7
	const intersection = (irMod * (rTwo + rOne + rBase)) / SCALAR_7
	return extra + intersection
}

/**
 * What a supplier earns, a year, as a fraction with seven decimals.
 *
 * Interest is paid by borrowers, so only the borrowed share of the pool earns
 * anything, and the backstop takes its cut of that before the suppliers see
 * it. Both of those come straight off the pool, which is why the number here
 * is lower than the one Blend's own borrow screen shows.
 */
export function supplyRate(reserve: Reserve, pool: PoolConfig): bigint {
	const supplied = (reserve.data.b_supply * reserve.data.b_rate) / SCALAR_12
	if (supplied <= 0n) return 0n
	const borrowed = (reserve.data.d_supply * reserve.data.d_rate) / SCALAR_12
	const util = borrowed >= supplied ? SCALAR_7 : (borrowed * SCALAR_7) / supplied
	if (util === 0n) return 0n
	const borrow = borrowRate(reserve.config, util, reserve.data.ir_mod)
	const afterBackstop = (borrow * (SCALAR_7 - BigInt(pool.bstop_rate))) / SCALAR_7
	return (afterBackstop * util) / SCALAR_7
}

/** Seven decimals to basis points, which is how every rate is carried here. */
function toBps(rate: bigint): number {
	return Number((rate * 10_000n) / SCALAR_7)
}

export class BlendFund implements Fund {
	readonly name: string
	readonly asset: string
	private readonly network: Network

	constructor(network: Network) {
		this.network = network
		this.asset = BLEND_RESERVE[network]?.code ?? "USDC"
		this.name = `blend-${network}`
	}

	get configured() {
		return Boolean(BLEND_POOL[this.network] && BLEND_RESERVE[this.network])
	}

	describe() {
		if (!this.configured) {
			return "Blend is a lending pool on Stellar. The mainnet pool is not wired up yet, so nothing of yours is in it."
		}
		return `A lending pool on Stellar. Your ${this.asset} is lent against collateral. The rate moves, and a pool that is fully lent out can make a withdrawal wait.`
	}

	private pool(network: Network): string {
		const id = BLEND_POOL[network]
		if (!id || !BLEND_RESERVE[network]) {
			throw new FundUnavailable(
				"Blend is not wired up on this network yet, so there is nothing to put money into.",
			)
		}
		return id
	}

	private reserveId(network: Network): string {
		const reserve = BLEND_RESERVE[network]
		if (!reserve) throw new FundUnavailable("Blend has no reserve set on this network.")
		return reserve.id
	}

	private async load(network: Network) {
		const pool = this.pool(network)
		const [reserve, config] = await Promise.all([
			read<Reserve>(network, pool, "get_reserve", [{ address: this.reserveId(network) }]),
			read<PoolConfig>(network, pool, "get_config"),
		])
		return { pool, reserve, config }
	}

	async rates(network: Network): Promise<FundRates> {
		const { reserve, config } = await this.load(network)
		const gross = toBps(supplyRate(reserve, config))
		/* Blend pays into the holder's own position. There is no point in the
		   flow where Rinde could take a cut without a vault contract of ours
		   standing between the two, and there is not one, so the spread is
		   zero and says so rather than being quietly assumed. */
		return { grossBps: gross, spreadBps: 0, netBps: gross }
	}

	async position(account: ChainAccount): Promise<FundPosition> {
		const { pool, reserve, config } = await this.load(account.network)
		const positions = await read<Positions>(account.network, pool, "get_positions", [
			{ address: account.publicKey },
		])
		const bTokens = atIndex(positions.supply, reserve.config.index)
		const held = (bTokens * reserve.data.b_rate) / SCALAR_12
		const gross = toBps(supplyRate(reserve, config))
		return {
			grossBps: gross,
			spreadBps: 0,
			netBps: gross,
			shares: fromStroops(held),
			/* Blend folds interest into the share price every time the reserve
			   is touched, so there is never an unwritten remainder to report. */
			pending: "0.0000000",
			since: reserve.data.last_time > 0n ? Number(reserve.data.last_time) : null,
		}
	}

	private request(type: number, amount: string): Arg {
		return {
			vec: [
				{
					struct: {
						address: { address: this.reserveId(this.network) },
						amount: { i128: toStroops(amount) },
						request_type: { u32: type },
					},
				},
			],
		}
	}

	private submit(account: ChainAccount, type: number, amount: string, note: InvokeNote) {
		const me = { address: account.publicKey } as const
		return invoke(
			account,
			this.pool(account.network),
			"submit",
			/* from, spender and to are all the account itself: Rinde never
			   holds the position and never routes the money anywhere else. */
			[me, me, me, this.request(type, amount)],
			note,
		)
	}

	async deposit(account: ChainAccount, amount: string, note: InvokeNote) {
		return this.submit(account, SUPPLY, amount, note)
	}

	/**
	 * Takes an amount back out, and refuses rather than taking what it can.
	 *
	 * Blend caps a withdrawal at whatever the address holds instead of
	 * failing, so asking for ten times your position empties it and reports
	 * success. That is safe, because the money only ever goes back to its own
	 * owner, but it would have Rinde print a number that never moved. The
	 * position is read first so the refusal is Rinde's and it is true.
	 */
	async redeem(account: ChainAccount, amount: string, note: InvokeNote) {
		const held = await this.position(account)
		if (Number(amount) > Number(held.shares)) {
			throw new FundRefused("You do not have that much in the pool.")
		}
		return this.submit(account, WITHDRAW, amount, note)
	}
}

/**
 * Blend's own error numbers, in words a person can act on.
 *
 * Only the ones a Rinde supply or withdrawal can actually hit are here. The
 * liquidation and auction codes belong to borrowing, which Rinde does not do.
 */
export const BLEND_REFUSALS: Record<number, string> = {
	8: "Enter an amount above zero.",
	10: "You do not have that much in the pool.",
	1204: "The pool is not taking deposits right now.",
	1206: "The pool is paused right now.",
	1207: "The pool is fully lent out, so that cannot come back out this second. It is still yours and still earning.",
	1220: "The pool is full and cannot take more right now.",
	1223: "That part of the pool is switched off right now.",
}
