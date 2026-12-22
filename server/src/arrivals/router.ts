import { findChainAccount, provisionChainAccount } from "../chain-accounts.js"
import { chainInfo, SOURCE_CHAINS } from "../chains.js"
import type { Chain, Network } from "../custody/types.js"
import { env } from "../env.js"
import { sweepIdle } from "../fund/sweep.js"
import { AttestationPending, attestationFor, CCTP_DOMAINS, corridor, IrisUnavailable } from "./cctp.js"
import { burnToStellar, BridgeBlocked, canBurn, findBurn } from "./bridge.js"
import { deliver, DeliveryBlocked, readyToReceive } from "./deliver.js"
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
	arbitrum: new EvmWatcher("arbitrum"),
	avalanche: new EvmWatcher("avalanche"),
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

	const route = corridor(current.sourceChain)

	if (current.state === "seen") {
		if (!canBurn(current.sourceChain, current.network)) {
			/* Solana, and any chain whose endpoint or stablecoin is missing. A
			   burn there is a different instruction set, not a different
			   address, so there is nothing here to point at it. `CCTP_TODO`
			   names what it would take. */
			const moved = await moveJob(current.id, "seen", {
				to: "blocked",
				detail: `Seen on ${route.from}. Rinde cannot sign on ${route.from} yet, so it is sitting where it landed.`,
			})
			return moved ?? current
		}

		/* Claim the leg BEFORE anything is broadcast. This is the whole of the
		   double spend protection: a process that dies mid-burn leaves a job
		   at `bridging`, and the `bridging` branch below asks the chain what
		   actually happened rather than burning a second time. Claiming after
		   the broadcast would leave a job at `seen` that the safety net picks
		   up and burns again, which is somebody's money gone twice. */
		const claimed = await moveJob(current.id, "seen", {
			to: "bridging",
			detail: `Carrying ${plain(current.amount)} from ${route.from} to Stellar.`,
		})
		if (!claimed) return current
		current = claimed
	}

	if (current.state === "bridging") {
		const door = await findChainAccount(
			current.accountId,
			current.sourceChain,
			current.network,
		)
		const home = await findChainAccount(current.accountId, "stellar", current.network)
		if (!door || !home) {
			const moved = await moveJob(current.id, "bridging", {
				to: "blocked",
				detail: "This account is missing an address the transfer needs.",
			})
			return moved ?? current
		}

		/* Either the burn already happened and this is a resumed job, or it
		   has not and this is the first attempt. The chain is the only thing
		   that knows which, so it is asked before anything is signed. */
		let hash: string | null = null
		try {
			hash = await findBurn(door)
		} catch {
			/* An endpoint that will not answer is a reason to wait, never a
			   reason to assume no burn happened. */
			const held = await noteFailure(
				current.id,
				"bridging",
				`Could not read ${route.from} to check whether the burn already went out.`,
				MAX_ATTEMPTS,
			)
			return held ?? current
		}

		if (!hash) {
			/* Opened while Circle is not yet involved, so the reserve is in
			   place before the attestation lands rather than after. */
			try {
				await readyToReceive(home)
				const burn = await burnToStellar({
					door,
					recipient: home.publicKey,
					amount: current.amount,
				})
				hash = burn.hash
			} catch (error) {
				if (error instanceof BridgeBlocked || error instanceof DeliveryBlocked) {
					const held = await noteFailure(
						current.id,
						"bridging",
						error.message,
						MAX_ATTEMPTS,
					)
					return held ?? current
				}
				throw error
			}
		}

		const moved = await moveJob(current.id, "bridging", {
			to: "attesting",
			detail: `Burned on ${route.from}. Waiting on Circle to sign it.`,
			bridgeRef: hash,
		})
		current = moved ?? current
	}

	if (current.state === "attesting") {
		if (!current.bridgeRef) {
			const moved = await moveJob(current.id, "attesting", {
				to: "blocked",
				detail: "This transfer is waiting on a burn it has no record of.",
			})
			return moved ?? current
		}

		const home = await findChainAccount(current.accountId, "stellar", current.network)
		if (!home) {
			const moved = await moveJob(current.id, "attesting", {
				to: "blocked",
				detail: "The money is on its way but this account has no Stellar address.",
			})
			return moved ?? current
		}

		let signed
		try {
			signed = await attestationFor(
				current.network,
				CCTP_DOMAINS[current.sourceChain],
				current.bridgeRef,
			)
		} catch (error) {
			if (error instanceof AttestationPending || error instanceof IrisUnavailable) {
				/* A wait, not a failure, so it does not spend an attempt. A
				   standard transfer waits for the source chain's own finality,
				   which is minutes, and a job that ran out of attempts while
				   waiting for somebody else's clock would be stopped for no
				   reason. */
				return current
			}
			throw error
		}

		if (signed.destinationDomain !== CCTP_DOMAINS.stellar) {
			const moved = await moveJob(current.id, "attesting", {
				to: "blocked",
				detail: `Circle says that burn was addressed to domain ${signed.destinationDomain}, not Stellar.`,
			})
			return moved ?? current
		}

		try {
			const delivered = await deliver({ account: home, attestation: signed, note: {} })
			const took = BigInt(signed.feeTaken)
			const moved = await moveJob(current.id, "attesting", {
				to: "credited",
				detail:
					took > 0n
						? `Arrived on Stellar. Circle took ${took} of it as a fee.`
						: "Arrived on Stellar.",
				creditRef: delivered.hash,
			})
			current = moved ?? current
		} catch (error) {
			if (error instanceof DeliveryBlocked) {
				const held = await noteFailure(
					current.id,
					"attesting",
					error.message,
					MAX_ATTEMPTS,
				)
				return held ?? current
			}
			throw error
		}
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
							: /* The sweep works on whatever the venue settles in. On
							     testnet that is XLM and a bridged arrival is USDC, so
							     "nothing idle" there means the dollars are sitting in
							     the account rather than that everything is at work. */
								current.asset !== "XLM" &&
									chainInfo("stellar").stablecoin[current.network] === null
								? "Arrived as USDC. The testnet venue settles in XLM, so it is waiting in cash."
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
				   Rinde cannot sign on still says so rather than implying
				   money put there will move. */
				carries:
					chain === "stellar"
						? "settles here"
						: canBurn(chain, network)
							? "crosses on Circle CCTP"
							: "no signer on this chain yet",
				/* The screen needs this as a yes or no, not as a phrase, so a
				   door that cannot move money says so in its own words rather
				   than inheriting a sentence written for the ones that can. */
				crosses: chain === "stellar" ? true : canBurn(chain, network),
			}
		}),
	)
}
