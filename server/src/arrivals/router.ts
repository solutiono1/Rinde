import { findChainAccount, provisionChainAccount } from "../chain-accounts.js"
import { chainInfo, SOURCE_CHAINS } from "../chains.js"
import type { Chain, Network } from "../custody/types.js"
import { env } from "../env.js"
import { sweepIdle } from "../fund/sweep.js"
import { corridor } from "./cctp.js"
import {
	listArrivals,
	moveJob,
	noteFailure,
	readMark,
	recordSighting,
	writeMark,
} from "./jobs.js"
import { EvmWatcher } from "./evm-watch.js"
import { SolanaWatcher } from "./solana-watch.js"
import { StellarWatcher } from "./stellar-watch.js"
import type { ArrivalJob, Watcher } from "./types.js"
import { WatcherUnavailable } from "./types.js"

/**
 * The arrival router.
 *
 * Two halves. Watching, which asks each chain what landed on an address and
 * turns anything new into a job. And driving, which takes a job and moves it
 * one leg, once, recording what that leg produced before it moves on.
 *
 * The thing worth being careful about is that this replaces a timer. Step 5
 * swept when the balance screen loaded, which meant money that arrived while
 * nobody was looking sat in cash. Now an arrival is an event, the event moves
 * a job, and the job's last leg is the sweep. `cron.ts` sweeps behind it for
 * anything a watcher missed, because a missed arrival is money not earning
 * and the person it belongs to will never know to ask.
 *
 * Every leg here is safe to run twice. `recordSighting` collides on a unique
 * index, `moveJob` only moves from the state the caller believed it was in,
 * and the sweep moves nothing when there is nothing idle.
 */

const WATCHERS: Record<Chain, Watcher> = {
	stellar: new StellarWatcher(),
	ethereum: new EvmWatcher("ethereum"),
	base: new EvmWatcher("base"),
	polygon: new EvmWatcher("polygon"),
	solana: new SolanaWatcher(),
}

/**
 * How many times a leg may fail before the job is called off.
 *
 * Some failures clear on their own: a chain that timed out, a venue mid
 * restart. Some never will, and the safety net cannot tell the two apart. Six
 * is a few minutes of retrying at the net's pace, which is long enough for
 * anything transient and short enough that a permanent failure stops being
 * free to the machine and invisible to the person.
 */
export const MAX_ATTEMPTS = 6

/**
 * An amount as a person would write it.
 *
 * The ledger holds seven places and the row keeps all of them. A sentence on
 * a screen does not need five zeros to say the same number.
 */
function plain(amount: string) {
	return amount.includes(".") ? amount.replace(/0+$/, "").replace(/\.$/, "") : amount
}

export type WatchReport = {
	chain: Chain
	ok: boolean
	found: number
	/** Set when the chain could not be read. The job table is untouched then. */
	problem?: string
}

/**
 * Asks one chain what landed on this account's address there.
 *
 * Records everything new, then moves the mark. That order is the whole of the
 * crash safety: stopping between the two re-reads a page next time, and a
 * re-read creates nothing.
 */
export async function watchOne(
	accountId: string,
	chain: Chain,
	network: Network = env.network,
): Promise<WatchReport> {
	const watcher = WATCHERS[chain]
	if (!watcher.ready(network)) {
		return { chain, ok: false, found: 0, problem: `Not wired on ${network}.` }
	}

	const account = await findChainAccount(accountId, chain, network)
	if (!account) {
		return { chain, ok: false, found: 0, problem: "No address on this chain yet." }
	}

	try {
		const mark = await readMark(accountId, chain, network)
		const { sightings, cursor } = await watcher.look({
			accountId,
			address: account.publicKey,
			network,
			cursor: mark,
		})

		let found = 0
		for (const sighting of sightings) {
			const { created } = await recordSighting(sighting)
			if (created) found += 1
		}

		if (cursor && cursor !== mark) await writeMark(accountId, chain, network, cursor)
		return { chain, ok: true, found }
	} catch (error) {
		if (error instanceof WatcherUnavailable) {
			return { chain, ok: false, found: 0, problem: error.message }
		}
		throw error
	}
}

/** Every chain this account has a door on. */
export async function watchAll(
	accountId: string,
	network: Network = env.network,
): Promise<WatchReport[]> {
	const chains: Chain[] = ["stellar", ...SOURCE_CHAINS]
	return Promise.all(chains.map((chain) => watchOne(accountId, chain, network)))
}

/**
 * Moves one job as far as it can go right now.
 *
 * Each leg is attempted once per call. A leg that cannot run says why and the
 * job stops there rather than spinning, because a job retrying a leg that
 * needs code written is a loop with a cost and no end.
 */
export async function driveJob(job: ArrivalJob): Promise<ArrivalJob> {
	let current = job

	if (current.state === "seen") {
		/* Everything before `credited` needs a signer on the source chain, and
		   there is not one. Saying so on the row beats a spinner that never
		   resolves, and `cctp.ts` carries the list of what is missing. */
		const route = corridor(current.sourceChain)
		const moved = await moveJob(current.id, "seen", {
			to: "blocked",
			detail: `Seen on ${route.from}. Carrying it to Stellar needs a signer on ${route.from}, which is not built yet, so it is sitting where it landed.`,
		})
		return moved ?? current
	}

	if (current.state === "credited") {
		const account = await findChainAccount(current.accountId, "stellar", current.network)
		if (!account) {
			const moved = await moveJob(current.id, "credited", {
				to: "blocked",
				detail: "The money is here but this account has no Stellar address, which should not be possible.",
			})
			return moved ?? current
		}

		/* The sweep is the last leg, and it is the one that makes "money goes
		   to work by itself" true rather than true-when-you-look. */
		let swept
		try {
			swept = await sweepIdle(account, {})
		} catch (error) {
			/* The money is already here and safe; only the putting-to-work
			   failed. Say that on the row, count the try, and let the cap end
			   it rather than retrying a broken leg until somebody notices. */
			const why = error instanceof Error ? error.message : String(error)
			const held = await noteFailure(
				current.id,
				"credited",
				`Arrived, but it could not be put to work: ${why}`,
				MAX_ATTEMPTS,
			)
			return held ?? current
		}
		if (swept.moved) {
			const moved = await moveJob(current.id, "credited", {
				to: "earning",
				detail: `${plain(swept.amount)} went to work.`,
				investRef: swept.hash,
			})
			current = moved ?? current
		} else {
			const moved = await moveJob(current.id, "credited", {
				to: "earning",
				detail:
					swept.why === "too-small"
						? "Too small to be worth a fee, so it is waiting in cash."
						: swept.why === "fund-unavailable"
							? "Arrived. The venue could not be reached, so it is in cash for now."
							: "Arrived and already at work.",
			})
			current = moved ?? current
		}
	}

	if (current.state === "earning") {
		const moved = await moveJob(current.id, "earning", {
			to: "done",
			detail: current.detail,
		})
		return moved ?? current
	}

	return current
}

/**
 * The whole thing for one account: look, then drive what was found.
 *
 * This is what an arrival event triggers, and what the safety net calls on a
 * schedule. Returns what each chain said so a caller can show it rather than
 * guess.
 */
export async function runArrivals(
	accountId: string,
	network: Network = env.network,
): Promise<{ reports: WatchReport[]; driven: number }> {
	const reports = await watchAll(accountId, network)

	const open = (await listArrivals(accountId, 50)).filter((job) => job.doneAt === null)

	let driven = 0
	for (const job of open) {
		/* One job that throws must not take the rest of the account's
		   arrivals with it. The job itself keeps its state and the net will
		   come back to it. */
		try {
			const after = await driveJob(job)
			if (after.state !== job.state) driven += 1
		} catch (error) {
			console.error(`[arrivals] job ${job.id} could not be driven`, error)
		}
	}

	return { reports, driven }
}

/**
 * One address per account per chain, made on first ask.
 *
 * ARCHITECTURE.md section 4 opens with this: a deposit address per source
 * chain scoped to the person, not a shared pool address, so an inbound
 * transfer is attributable without anybody quoting a reference number.
 */
export async function doorsFor(accountId: string, network: Network = env.network) {
	const chains: Chain[] = ["stellar", ...SOURCE_CHAINS]
	return Promise.all(
		chains.map(async (chain) => {
			const info = chainInfo(chain)
			const account = await provisionChainAccount(accountId, chain, network)
			return {
				chain,
				label: info.label,
				address: account.publicKey,
				asset: chain === "stellar" && network === "testnet" ? "XLM" : "USDC",
				explorer: info.explorer[network],
				watched: WATCHERS[chain].ready(network),
				/* Stellar is the destination. The rest are doors, and a door
				   that cannot carry anything across yet says so. */
				carries: chain === "stellar" ? "settles here" : "needs the bridge leg",
			}
		}),
	)
}
