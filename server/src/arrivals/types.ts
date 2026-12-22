import type { Chain, Network } from "../custody/types.js"

/**
 * An arrival, and how far along it is.
 *
 * The states are a straight line with two ways off it. Money is seen on its
 * own chain, turned into dollars if it was not already, carried to Stellar,
 * credited, and put to work. A job that cannot go further stops at `blocked`
 * with a reason written on it, and one that is finished stops at `done`.
 *
 * The order matters, because resuming a job means asking which leg is next
 * rather than replaying the ones behind it.
 */
export const ARRIVAL_STATES = [
	/** Spotted on the source chain. Nothing has been done with it. */
	"seen",
	/** Being turned into a stablecoin on the chain it landed on. */
	"liquidating",
	/** It is dollars now, still on the source chain. */
	"liquidated",
	/** Burned on the source chain, on its way to Stellar. */
	"bridging",
	/** Waiting on Circle to attest the burn. */
	"attesting",
	/** Dollars are on the Rinde address on Stellar. */
	"credited",
	/** In the venue, earning. */
	"earning",
	"done",
	/** Stopped, and `detail` says why in a sentence. */
	"blocked",
] as const

export type ArrivalState = (typeof ARRIVAL_STATES)[number]

/** What a person is shown. Nine internal states would be noise to them. */
export const ARRIVAL_STAGE: Record<ArrivalState, string> = {
	seen: "Spotted",
	liquidating: "Converting",
	liquidated: "Converting",
	bridging: "On its way",
	attesting: "On its way",
	credited: "Arrived",
	earning: "Arrived",
	done: "Arrived",
	blocked: "Held up",
}

export type ArrivalJob = {
	id: string
	accountId: string
	sourceChain: Chain
	network: Network
	/** How the source chain names this exact movement. The idempotency key. */
	sourceRef: string
	asset: string
	amount: string
	state: ArrivalState
	detail: string
	attempts: number
	liquidateRef: string | null
	bridgeRef: string | null
	creditRef: string | null
	investRef: string | null
	seenAt: Date
	updatedAt: Date
	doneAt: Date | null
}

/** What a watcher found. One of these becomes at most one job. */
export type Sighting = {
	accountId: string
	sourceChain: Chain
	network: Network
	sourceRef: string
	asset: string
	amount: string
	/** Where the job starts. Stellar's own arrivals start already credited. */
	state: ArrivalState
	detail: string
	creditRef?: string
}

export interface Watcher {
	readonly chain: Chain
	/** False when nothing is configured for this network, so callers can say so. */
	ready(network: Network): boolean
	/** Everything new on this address since the mark. */
	look(input: {
		accountId: string
		address: string
		network: Network
		cursor: string | null
	}): Promise<{ sightings: Sighting[]; cursor: string | null }>
}

export class WatcherUnavailable extends Error {}
