import { HORIZON } from "../stellar.js"
import type { Network } from "../custody/types.js"
import type { Sighting, Watcher } from "./types.js"
import { WatcherUnavailable } from "./types.js"

/**
 * Money landing on a Rinde address, on Stellar.
 *
 * This is the door that carries money today, so it is the one that is real.
 * Horizon keeps a payments feed per account with a paging token on every
 * entry, which is exactly the cursor an idempotent watcher needs: ask for
 * everything after the last token, record it, then move the token.
 *
 * The order is deliberate. The mark moves last, so a crash between recording
 * and marking re-reads a page rather than skipping one. Re-reading is free,
 * because a sighting that already has a job creates nothing.
 *
 * A Stellar arrival starts at `credited`, not at `seen`. There is nothing to
 * liquidate and nothing to bridge: the dollars are already on the address
 * they were going to. The only leg left is putting them to work.
 */

type Payment = {
	id: string
	type: string
	transaction_hash: string
	paging_token: string
	from?: string
	to?: string
	amount?: string
	asset_type?: string
	asset_code?: string
	starting_balance?: string
	account?: string
	funder?: string
}

const PAGE = 50

export class StellarWatcher implements Watcher {
	readonly chain = "stellar" as const

	ready(network: Network) {
		return Boolean(HORIZON[network])
	}

	async look(input: {
		accountId: string
		address: string
		network: Network
		cursor: string | null
	}) {
		const url = new URL(`${HORIZON[input.network]}/accounts/${input.address}/payments`)
		url.searchParams.set("order", "asc")
		url.searchParams.set("limit", String(PAGE))
		if (input.cursor) url.searchParams.set("cursor", input.cursor)

		let body: { _embedded?: { records?: Payment[] } }
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
			if (response.status === 404) {
				/* The address exists in our table but not yet on the ledger.
				   Normal for an account nobody has funded. Nothing to read. */
				return { sightings: [], cursor: input.cursor }
			}
			if (!response.ok) {
				throw new WatcherUnavailable(`Horizon answered ${response.status}`)
			}
			body = (await response.json()) as typeof body
		} catch (error) {
			if (error instanceof WatcherUnavailable) throw error
			throw new WatcherUnavailable(String(error))
		}

		const records = body._embedded?.records ?? []
		const sightings: Sighting[] = []
		let cursor = input.cursor

		for (const record of records) {
			cursor = record.paging_token
			const found = read(record, input.address)
			if (!found) continue
			sightings.push({
				accountId: input.accountId,
				sourceChain: "stellar",
				network: input.network,
				/* Horizon's operation id names one payment and never another,
				   which is what makes this idempotent. The transaction hash
				   would not: one transaction can carry several payments. */
				sourceRef: record.id,
				asset: found.asset,
				amount: found.amount,
				state: "credited",
				detail: `Arrived on Stellar${found.from ? ` from ${short(found.from)}` : ""}.`,
				creditRef: record.transaction_hash,
			})
		}

		return { sightings, cursor }
	}
}

/** Only money coming in, and only in a shape this build settles in. */
function read(record: Payment, address: string) {
	if (record.type === "create_account" && record.account === address) {
		/* The first payment an account ever gets arrives as the operation that
		   creates it, which is a different shape and is still money arriving. */
		return {
			asset: "XLM",
			amount: record.starting_balance ?? "0",
			from: record.funder,
		}
	}

	if (record.type !== "payment") return null
	if (record.to !== address) return null
	if (record.from === address) return null
	if (!record.amount) return null

	return {
		asset: record.asset_type === "native" ? "XLM" : (record.asset_code ?? "?"),
		amount: record.amount,
		from: record.from,
	}
}

function short(address: string) {
	return `${address.slice(0, 4)}…${address.slice(-4)}`
}
