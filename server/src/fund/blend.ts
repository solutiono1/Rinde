import type { ChainAccount } from "../chain-accounts.js"
import type { Network } from "../custody/types.js"
import { fromStroops, invoke, read, toStroops, type Arg } from "../soroban.js"
import { setting } from "../lib/setting.js"
import { STABLE } from "../assets.js"
import { lookupAccount, openTrustline } from "../stellar.js"
import {
	FundRefused,
	FundUnavailable,
	type Borrowable,
	type Fund,
	type FundLoan,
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

/**
 * Which reserve a loan is drawn in.
 *
 * USDC, because the point of borrowing is to spend without selling, and a loan
 * denominated in the same volatile asset that backs it would move with the
 * collateral and defeat that. Unset on mainnet for the same reason the supply
 * reserve is: it has not been checked against a mainnet deployment.
 */
export const BLEND_BORROW: Record<
	Network,
	{ id: string; code: string; issuer: string } | null
> = {
	testnet: borrowFrom("testnet"),
	mainnet: borrowFrom("mainnet"),
}

function borrowFrom(network: Network) {
	const stable = STABLE[network]
	if (!stable) return null
	return { id: stable.contract, code: stable.code, issuer: stable.issuer }
}

/** What has to be true before Blend runs on mainnet. */
export const BLEND_TODO = [
	"A mainnet pool id, read from Blend's own mainnet manifest rather than carried over from testnet.",
	"The mainnet USDC reserve id, checked against the Circle issuer and not matched on the asset code.",
	"A rule for what Rinde does when a withdrawal is refused for utilization, because the pool is allowed to say no and the person has to be told something true.",
	"The mainnet USDC reserve a loan would be drawn in, and its issuer read off the contract rather than matched on the asset code.",
	"A measured mainnet figure for the loan cap. The 40% here is a judgement against testnet factors, not something observed through a real liquidation.",
	"A decision on Rinde's spread. Blend pays into the holder's own position, so there is nothing to skim without a vault contract of ours in between.",
]

/**
 * Blend's request types, as its own integration docs number them.
 *
 * The balance goes in as collateral rather than as a plain supply, because a
 * plain supply earns but cannot be borrowed against, and borrowing against it
 * without selling it is the whole point. Both still earn the supply rate.
 */
const SUPPLY_COLLATERAL = 2
const WITHDRAW_COLLATERAL = 3
const BORROW = 4
const REPAY = 5

/* Kept because positions opened before the move to collateral are still sitting
   under the plain supply key, and they have to stay readable and withdrawable.
   Nothing goes in under it any more, so there is no SUPPLY here to match. */
const WITHDRAW = 1

/**
 * The most of a position Rinde will lend against, as a fraction.
 *
 * Blend would allow far more: with a 0.90 collateral factor on XLM and a 0.95
 * liability factor on USDC the pool itself only stops a loan near 85%, and a
 * loan that size is liquidated by an ordinary day's move. This is the number
 * Rinde refuses at, and it is deliberately well inside the pool's own limit so
 * that a person spending from their balance is not one bad afternoon from
 * losing it. BLEND_MAX_LTV overrides it for testing.
 */
const DEFAULT_MAX_LTV = 0.4

export function maxLtv(): number {
	const asked = Number(process.env.BLEND_MAX_LTV)
	return Number.isFinite(asked) && asked > 0 && asked <= 0.85 ? asked : DEFAULT_MAX_LTV
}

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

/**
 * How much of a position can leave while the cap still holds.
 *
 * A loan is secured on the collateral, so the part of it the debt needs is not
 * the person's to take back. Taking it anyway is how an ordinary payment turns
 * into a liquidation, which is why this is arithmetic in one place rather than
 * a check written out at each of the three callers that redeem.
 *
 * `shares` and the answer are in the position's own asset. `worth` and `debt`
 * are both in the borrowed asset, because that is the only unit in which the
 * two can honestly be compared.
 */
export function freeCollateral(shares: number, worth: number, debt: number, cap: number): number {
	if (debt <= 0) return shares
	if (worth <= 0 || cap <= 0) return 0
	/* The debt needs debt/cap of collateral behind it. Whatever is left over
	   is free, as a share of the position rather than as a price, so the
	   answer comes back in the asset the caller is redeeming. */
	return Math.max(0, shares * (1 - debt / (worth * cap)))
}

/** Seven decimals to basis points, which is how every rate is carried here. */
function toBps(rate: bigint): number {
	return Number((rate * 10_000n) / SCALAR_7)
}

export class BlendFund implements Fund, Borrowable {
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
		/* Collateral first, because that is where a deposit lands now, with
		   the plain supply added so a position opened before that still reads
		   as the person's money rather than vanishing from the screen. */
		const bTokens =
			atIndex(positions.collateral, reserve.config.index) +
			atIndex(positions.supply, reserve.config.index)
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

	private borrowId(network: Network): string {
		const reserve = BLEND_BORROW[network]
		if (!reserve) {
			throw new FundUnavailable("Blend has no reserve to lend from on this network.")
		}
		return reserve.id
	}

	private one(type: number, amount: string, asset: string) {
		return {
			struct: {
				address: { address: asset },
				amount: { i128: toStroops(amount) },
				request_type: { u32: type },
			},
		}
	}

	private submit(
		account: ChainAccount,
		requests: ReturnType<BlendFund["one"]>[],
		note: InvokeNote,
	) {
		const me = { address: account.publicKey } as const
		return invoke(
			account,
			this.pool(account.network),
			"submit",
			/* from, spender and to are all the account itself: Rinde never
			   holds the position and never routes the money anywhere else. */
			[me, me, me, { vec: requests } as Arg],
			note,
		)
	}

	async deposit(account: ChainAccount, amount: string, note: InvokeNote) {
		return this.submit(
			account,
			[this.one(SUPPLY_COLLATERAL, amount, this.reserveId(account.network))],
			note,
		)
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
		/* Checked at the venue and not only at the caller, because every path
		   that takes money out passes through here and a loan is secured on
		   what is being taken. */
		const state = await this.loan(account)
		if (Number(state.debt) > 0 && Number(amount) > Number(state.redeemable)) {
			throw new FundRefused(
				`You owe ${state.debt} ${state.asset} against this, so ${state.redeemable} ${this.asset} of it can come out. Pay some back to free the rest.`,
			)
		}
		const id = this.reserveId(account.network)
		const positions = await read<Positions>(
			account.network,
			this.pool(account.network),
			"get_positions",
			[{ address: account.publicKey }],
		)
		const { reserve } = await this.load(account.network)
		/* Whichever key the money went in under has to be the key it comes out
		   under, or the pool refuses a withdrawal the person can see they are
		   owed. Plain supply is drained first because it earns the same and
		   backs nothing, so taking it leaves the loan the best collateral. */
		const plain = (atIndex(positions.supply, reserve.config.index) * reserve.data.b_rate) / SCALAR_12
		const fromPlain = Math.min(Number(amount), Number(fromStroops(plain)))
		const requests = []
		if (fromPlain > 0) requests.push(this.one(WITHDRAW, fromPlain.toFixed(7), id))
		const rest = Number(amount) - fromPlain
		if (rest > 0) requests.push(this.one(WITHDRAW_COLLATERAL, rest.toFixed(7), id))
		return this.submit(account, requests, note)
	}

	/** The pool's own price for an asset, to seven decimals. */
	private async price(network: Network, oracle: string, asset: string): Promise<number> {
		const quoted = await read<{ price: bigint; timestamp: bigint } | null>(
			network,
			oracle,
			"lastprice",
			/* Blend's oracle takes SEP-40's Asset enum, and a variant goes in
			   as a vec of its name and its payload. */
			[{ vec: [{ symbol: "Stellar" }, { address: asset }] }],
		)
		if (!quoted) {
			throw new FundUnavailable("The pool has no price for that right now, so nothing was borrowed.")
		}
		return Number(fromStroops(quoted.price))
	}

	/**
	 * What is owed, what backs it, and what more could be drawn.
	 *
	 * Priced by the pool's own oracle and nothing else. The pool liquidates on
	 * its number, so a second opinion on screen would only tell somebody they
	 * were safe while the pool disagreed.
	 */
	/**
	 * What the account holds of the asset a loan is written in.
	 *
	 * Read off the chain rather than off a cached figure, because the only
	 * question it answers is whether a transfer will go through.
	 */
	private async held(account: ChainAccount): Promise<number> {
		const onChain = await lookupAccount(account.publicKey, account.network).catch(() => null)
		if (!onChain) return 0
		return Number(onChain.balances.find((b) => b.asset === this.asset)?.amount ?? 0)
	}

	async loan(account: ChainAccount): Promise<FundLoan> {
		const network = account.network
		const pool = this.pool(network)
		const borrowId = this.borrowId(network)
		const code = BLEND_BORROW[network]?.code ?? "USDC"

		const [held, debtReserve, config, positions] = await Promise.all([
			this.position(account),
			read<Reserve>(network, pool, "get_reserve", [{ address: borrowId }]),
			read<PoolConfig>(network, pool, "get_config"),
			read<Positions>(network, pool, "get_positions", [{ address: account.publicKey }]),
		])
		const [backing, borrowed] = await Promise.all([
			this.price(network, config.oracle, this.reserveId(network)),
			this.price(network, config.oracle, borrowId),
		])
		if (borrowed <= 0) {
			throw new FundUnavailable("The pool has no price for that right now, so nothing was borrowed.")
		}

		const dTokens = atIndex(positions.liabilities, debtReserve.config.index)
		const owed = Number(fromStroops((dTokens * debtReserve.data.d_rate) / SCALAR_12))
		/* The position is worth whatever it would buy of the borrowed asset,
		   because that is the unit the debt is in and the only one in which
		   the two can honestly be compared. */
		const worth = (Number(held.shares) * backing) / borrowed
		const room = worth * maxLtv() - owed
		/* What can still be taken out. A loan is secured on this position, so
		   redeeming freely would walk the person into a liquidation by way of
		   an ordinary payment. Below the cap the whole position is free; above
		   it, only the part the debt does not need. */
		const free = freeCollateral(Number(held.shares), worth, owed, maxLtv())

		const supplied = (debtReserve.data.b_supply * debtReserve.data.b_rate) / SCALAR_12
		const out = (debtReserve.data.d_supply * debtReserve.data.d_rate) / SCALAR_12
		const util = supplied <= 0n ? 0n : out >= supplied ? SCALAR_7 : (out * SCALAR_7) / supplied

		return {
			debt: owed.toFixed(7),
			collateral: worth.toFixed(7),
			borrowable: Math.max(0, room).toFixed(7),
			redeemable: free.toFixed(7),
			ltv: worth > 0 ? owed / worth : 0,
			maxLtv: maxLtv(),
			rateBps: toBps(borrowRate(debtReserve.config, util, debtReserve.data.ir_mod)),
			asset: code,
		}
	}

	/**
	 * Draws a loan against the position instead of selling it.
	 *
	 * The refusals are Rinde's own and happen before the pool is asked, so a
	 * person is told what they can borrow rather than reading a revert. The
	 * pool would allow far more than this; see maxLtv for why it is not
	 * offered.
	 */
	async borrow(account: ChainAccount, amount: string, note: InvokeNote) {
		if (!(Number(amount) > 0)) throw new FundRefused("Enter an amount above zero.")
		const { config } = await this.load(account.network)
		/* Blend refuses a borrow on a pool that is frozen or on ice, and says
		   so with a revert. Checked here so the reason is in words. */
		if (config.status > 1) {
			throw new FundRefused("The pool is not lending right now. What you have is still earning.")
		}
		const state = await this.loan(account)
		if (Number(amount) > Number(state.borrowable)) {
			throw new FundRefused(
				`You can borrow up to ${state.borrowable} ${state.asset} against what you have earning.`,
			)
		}

		/* The loan is paid out as a classic asset, and an account with no
		   trustline to it cannot receive one: the pool fails with its token's
		   error 13 and the person is told nothing useful. Opening it is
		   idempotent and costs a reserve, so it happens here, once, at the
		   point it is actually needed. */
		const asset = BLEND_BORROW[account.network]
		if (asset) {
			await openTrustline({
				publicKey: account.publicKey,
				keyRef: account.keyRef,
				custodian: account.custodian,
				code: asset.code,
				issuer: asset.issuer,
				network: account.network,
			})
		}
		return this.submit(account, [this.one(BORROW, amount, this.borrowId(account.network))], note)
	}

	/**
	 * Pays a loan back, or clears it.
	 *
	 * Interest accrues every second, so a debt read a moment ago is already
	 * slightly stale by the time a transaction lands. Repaying exactly what
	 * the screen said therefore leaves a few stroops behind, every time,
	 * and refusing anything larger meant a loan could be made small but
	 * never actually closed.
	 *
	 * So "all" sends a little more than the debt on purpose. Blend's own
	 * repay caps the burn at the liability and transfers the difference
	 * straight back (apply_repay in its pool contract: where the repayment
	 * exceeds what is owed, it refunds the excess in the same call), so the
	 * margin costs nothing but a moment in the pool.
	 *
	 * A named amount larger than the debt is still refused, because that is
	 * a typo rather than an intention, and "all" is there for the intention.
	 */
	async repay(account: ChainAccount, amount: string | "all", note: InvokeNote) {
		const state = await this.loan(account)
		if (!(Number(state.debt) > 0)) throw new FundRefused("You do not owe anything.")

		if (amount === "all") {
			const held = await this.held(account)
			const clearing = clearingAmount(state.debt, held)
			if (clearing === null) {
				throw new FundRefused(
					`You hold ${held.toFixed(2)} ${state.asset} and owe ${state.debt}. Clearing it takes at least what is owed.`,
				)
			}
			return this.submit(
				account,
				[this.one(REPAY, clearing, this.borrowId(account.network))],
				note,
			)
		}

		if (!(Number(amount) > 0)) throw new FundRefused("Enter an amount above zero.")
		if (Number(amount) > Number(state.debt)) {
			throw new FundRefused(
				`You owe ${state.debt} ${state.asset}, which is less than that. Clear it instead if you want it gone.`,
			)
		}
		return this.submit(account, [this.one(REPAY, amount, this.borrowId(account.network))], note)
	}
}

/** The margin a clearing repayment carries over the debt it was quoted. */
export const CLEARING_MARGIN = 0.001

/**
 * What to send to clear a debt, given the debt and what the person holds.
 *
 * A tenth of a percent covers well over an hour of interest even at the rates
 * a nearly fully lent testnet pool quotes, and the pool hands back whatever
 * the burn did not need. Paying the quoted figure exactly is what leaves the
 * loan open at a few stroops for ever.
 *
 * The margin has to be money that exists. Borrow 25 USDC and you hold 25
 * USDC, so asking the pool for 25.025 is a transfer the account cannot make
 * and Blend refuses the lot with its code 10. Found by running it against
 * the live pool, not by reading it. So the margin is taken where there is
 * room for it and dropped where there is not, and below the debt there is
 * nothing to clear with, which the caller is told rather than discovering
 * from the pool.
 */
export function clearingAmount(debt: string, balance: number) {
	const owed = Number(debt)
	const wanted = owed * (1 + CLEARING_MARGIN)
	if (balance >= wanted) return wanted.toFixed(7)
	if (balance >= owed) return balance.toFixed(7)
	return null
}

/**
 * Blend's own error numbers, in words a person can act on.
 *
 * Only the ones Rinde can actually hit are here. The auction and liquidation
 * codes are not, because Rinde never bids in one: a loan it cannot keep inside
 * its own cap is refused before the pool is asked. Anything unmapped reaches
 * the person as the pool's own refusal rather than as a guess at its meaning.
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
