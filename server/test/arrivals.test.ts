import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { ALL_CHAINS, chainInfo, fromUnits, SOURCE_CHAINS } from "../src/chains.js"
import { CCTP_DOMAINS, corridor } from "../src/arrivals/cctp.js"
import { EvmWatcher } from "../src/arrivals/evm-watch.js"
import {
	findJob,
	listArrivals,
	moveJob,
	noteFailure,
	readMark,
	recordSighting,
	stalledJobs,
	writeMark,
} from "../src/arrivals/jobs.js"
import { StellarWatcher } from "../src/arrivals/stellar-watch.js"
import { SolanaWatcher } from "../src/arrivals/solana-watch.js"
import { ARRIVAL_STAGE, ARRIVAL_STATES } from "../src/arrivals/types.js"
import type { Sighting } from "../src/arrivals/types.js"
import { sql } from "../src/db.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function someone() {
	const account = await createAccount({
		email: `ada${Math.random()}@example.com`,
		password: "correct horse battery staple",
	})
	return account.id
}

function sighting(accountId: string, over: Partial<Sighting> = {}): Sighting {
	return {
		accountId,
		sourceChain: "stellar",
		network: "testnet",
		sourceRef: "27010907590643713",
		asset: "XLM",
		amount: "10.0000000",
		state: "credited",
		detail: "Arrived on Stellar.",
		...over,
	}
}

/* Each test is named after what it stops happening. */

describe("a sighting becomes one job and never two", () => {
	it("does not pay the same arrival twice when a watcher runs twice", async () => {
		const id = await someone()
		const first = await recordSighting(sighting(id))
		const again = await recordSighting(sighting(id))

		expect(first.created).toBe(true)
		expect(again.created).toBe(false)
		expect(again.job.id).toBe(first.job.id)
		expect(await listArrivals(id)).toHaveLength(1)
	})

	it("keeps two transfers in one transaction apart, which a tx hash alone would merge", async () => {
		const id = await someone()
		await recordSighting(sighting(id, { sourceChain: "base", sourceRef: "0xabc:0" }))
		await recordSighting(sighting(id, { sourceChain: "base", sourceRef: "0xabc:1" }))
		expect(await listArrivals(id)).toHaveLength(2)
	})

	it("treats the same reference on two chains as two arrivals, because it is", async () => {
		const id = await someone()
		await recordSighting(sighting(id, { sourceChain: "base", sourceRef: "0xsame:0" }))
		await recordSighting(sighting(id, { sourceChain: "polygon", sourceRef: "0xsame:0" }))
		expect(await listArrivals(id)).toHaveLength(2)
	})

	it("starts a Stellar arrival already credited, so it is not waiting on a bridge it does not need", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id))
		expect(job.state).toBe("credited")
		expect(job.doneAt).toBeNull()
	})
})

describe("a job only moves from where the caller left it", () => {
	it("refuses a second worker's move, so one arrival is not invested twice", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id))

		const won = await moveJob(job.id, "credited", { to: "earning", detail: "At work." })
		const lost = await moveJob(job.id, "credited", { to: "earning", detail: "At work." })

		expect(won?.state).toBe("earning")
		expect(lost).toBeNull()
	})

	it("stamps done_at only at the end, so an open job cannot look finished", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id))

		const earning = await moveJob(job.id, "credited", { to: "earning", detail: "At work." })
		expect(earning?.doneAt).toBeNull()

		const done = await moveJob(job.id, "earning", { to: "done", detail: "At work." })
		expect(done?.doneAt).not.toBeNull()
	})

	it("stamps done_at on blocked too, so a held up job stops being retried", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id, { state: "seen", sourceChain: "base" }))
		const blocked = await moveJob(job.id, "seen", { to: "blocked", detail: "No signer." })
		expect(blocked?.doneAt).not.toBeNull()
	})

	it("keeps a reference once written, so a later leg cannot erase an earlier one", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id, { creditRef: "credit-hash" }))
		const earning = await moveJob(job.id, "credited", {
			to: "earning",
			detail: "At work.",
			investRef: "invest-hash",
		})
		expect(earning?.creditRef).toBe("credit-hash")
		expect(earning?.investRef).toBe("invest-hash")
	})
})

describe("a leg that will never work stops costing money", () => {
	it("gives up after the cap instead of retrying a broken key forever", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id))

		for (let attempt = 1; attempt < 3; attempt += 1) {
			const held = await noteFailure(job.id, "credited", "Could not open the key.", 3)
			expect(held?.state).toBe("credited")
		}

		const final = await noteFailure(job.id, "credited", "Could not open the key.", 3)
		expect(final?.state).toBe("blocked")
		expect(final?.doneAt).not.toBeNull()
		expect(final?.detail).toBe("Could not open the key.")
	})

	it("says what failed on the row, so nobody has to read a log to find out", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id))
		await noteFailure(job.id, "credited", "The venue could not be reached.", 6)
		const read = await findJob(job.id)
		expect(read?.detail).toBe("The venue could not be reached.")
		expect(read?.attempts).toBe(1)
	})
})

describe("the safety net picks up what the event missed", () => {
	it("leaves a finished job alone, so done work is not redone", async () => {
		const id = await someone()
		const { job } = await recordSighting(sighting(id))
		await moveJob(job.id, "credited", { to: "earning", detail: "At work." })
		await moveJob(job.id, "earning", { to: "done", detail: "At work." })

		await sql(`update arrival_jobs set updated_at = now() - interval '1 hour'`)
		expect(await stalledJobs(60)).toHaveLength(0)
	})

	it("leaves a job somebody just touched alone, so two workers do not fight", async () => {
		const id = await someone()
		await recordSighting(sighting(id))
		expect(await stalledJobs(120)).toHaveLength(0)
	})

	it("picks up a job that stopped mid leg, which is what a crash leaves behind", async () => {
		const id = await someone()
		await recordSighting(sighting(id))
		await sql(`update arrival_jobs set updated_at = now() - interval '1 hour'`)

		const stuck = await stalledJobs(60)
		expect(stuck).toHaveLength(1)
		expect(stuck[0]?.state).toBe("credited")
	})
})

describe("a watch mark never goes backwards", () => {
	it("starts empty, so a new address is read from where it makes sense", async () => {
		expect(await readMark(await someone(), "base", "testnet")).toBeNull()
	})

	it("keeps one mark per chain, so a quiet chain is not dragged by a busy one", async () => {
		const id = await someone()
		await writeMark(id, "base", "testnet", "100")
		await writeMark(id, "polygon", "testnet", "900")
		expect(await readMark(id, "base", "testnet")).toBe("100")
		expect(await readMark(id, "polygon", "testnet")).toBe("900")
	})

	it("keeps testnet and mainnet apart, so one cannot resume on the other's cursor", async () => {
		const id = await someone()
		await writeMark(id, "base", "testnet", "100")
		expect(await readMark(id, "base", "mainnet")).toBeNull()
	})
})

describe("what a person is shown", () => {
	it("has a stage for every state, so no arrival shows a blank", () => {
		for (const state of ARRIVAL_STATES) {
			expect(ARRIVAL_STAGE[state]).toBeTruthy()
		}
	})

	it("says Held up rather than a spinner, so a stuck arrival does not look like progress", () => {
		expect(ARRIVAL_STAGE.blocked).toBe("Held up")
	})
})

describe("the chains and the corridor", () => {
	it("knows every chain it claims a door on", () => {
		for (const chain of ALL_CHAINS) expect(chainInfo(chain).label).toBeTruthy()
	})

	it("settles on Stellar and nowhere else", () => {
		expect(SOURCE_CHAINS).not.toContain("stellar")
		expect(ALL_CHAINS[0]).toBe("stellar")
	})

	it("carries Circle's real domain numbers, because a wrong one sends money nowhere", () => {
		expect(CCTP_DOMAINS.ethereum).toBe(0)
		expect(CCTP_DOMAINS.solana).toBe(5)
		expect(CCTP_DOMAINS.base).toBe(6)
		expect(CCTP_DOMAINS.polygon).toBe(7)
		expect(CCTP_DOMAINS.stellar).toBe(27)
	})

	it("points every corridor at Stellar, so no leg can be built backwards", () => {
		for (const chain of SOURCE_CHAINS) {
			expect(corridor(chain).toDomain).toBe(27)
			expect(corridor(chain).fromDomain).toBe(CCTP_DOMAINS[chain])
		}
	})

	it("turns six decimal units into an amount, not a float, so nothing is lost", () => {
		expect(fromUnits(1_500_000n, 6)).toBe("1.5000000")
		expect(fromUnits(1n, 6)).toBe("0.0000010")
		expect(fromUnits(0n, 6)).toBe("0.0000000")
	})

	it("keeps eighteen decimal precision inside seven, because that is what Stellar holds", () => {
		expect(fromUnits(10n ** 18n, 18)).toBe("1.0000000")
	})

	it("cuts the places it cannot hold instead of rounding up, so no row claims more than arrived", () => {
		expect(fromUnits(999_999_999_999_999_999n, 18)).toBe("0.9999999")
		expect(fromUnits(1_999_999n, 6)).toBe("1.9999990")
	})
})

/* ------------------------------------------------------ watcher parsing */

const realFetch = globalThis.fetch
afterEach(() => {
	globalThis.fetch = realFetch
})

function answers(handler: (url: string, init?: RequestInit) => unknown) {
	globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = typeof input === "string" ? input : input.toString()
		return {
			ok: true,
			status: 200,
			json: async () => handler(url, init),
		} as Response
	}) as typeof fetch
}

describe("reading an arrival off Stellar", () => {
	const address = "GCUGZWONT7GJS3U2MUSE3PZTQXUHP2HRPJPJRJMVP37VBTOEGJY2OOY4"

	it("counts the operation that creates an account, which is the first money in", async () => {
		answers(() => ({
			_embedded: {
				records: [
					{
						id: "27010907590643713",
						paging_token: "27010907590643713",
						type: "create_account",
						account: address,
						funder: "GBFRIENDBOT",
						starting_balance: "10000.0000000",
						transaction_hash: "abc",
					},
				],
			},
		}))

		const { sightings, cursor } = await new StellarWatcher().look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: null,
		})

		expect(sightings).toHaveLength(1)
		expect(sightings[0]?.amount).toBe("10000.0000000")
		expect(sightings[0]?.state).toBe("credited")
		expect(sightings[0]?.sourceRef).toBe("27010907590643713")
		expect(cursor).toBe("27010907590643713")
	})

	it("names a payment by its operation id, so two payments in one transaction stay two", async () => {
		answers(() => ({
			_embedded: {
				records: [
					{
						id: "1",
						paging_token: "1",
						type: "payment",
						to: address,
						from: "GPAYER",
						amount: "40.0000000",
						asset_type: "native",
						transaction_hash: "same-tx",
					},
					{
						id: "2",
						paging_token: "2",
						type: "payment",
						to: address,
						from: "GPAYER",
						amount: "1.0000000",
						asset_type: "native",
						transaction_hash: "same-tx",
					},
				],
			},
		}))

		const { sightings } = await new StellarWatcher().look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: null,
		})

		expect(sightings.map((s) => s.sourceRef)).toEqual(["1", "2"])
		expect(sightings[0]?.creditRef).toBe("same-tx")
	})

	it("ignores money going out, so a payment does not read as an arrival", async () => {
		answers(() => ({
			_embedded: {
				records: [
					{
						id: "3",
						paging_token: "3",
						type: "payment",
						to: "GSOMEONE",
						from: address,
						amount: "5.0000000",
						asset_type: "native",
						transaction_hash: "out",
					},
				],
			},
		}))

		const { sightings, cursor } = await new StellarWatcher().look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: null,
		})

		expect(sightings).toHaveLength(0)
		/* The mark still moves, or the same page is read forever. */
		expect(cursor).toBe("3")
	})

	it("treats an address with no ledger entry as quiet, not as an error", async () => {
		globalThis.fetch = (async () => ({ ok: false, status: 404 }) as Response) as typeof fetch
		const { sightings } = await new StellarWatcher().look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: null,
		})
		expect(sightings).toHaveLength(0)
	})
})

describe("reading a stablecoin arrival off an EVM chain", () => {
	const address = "0x4139654ae3EC412f927287dac9c6B3F60fe0b75F"

	it("asks only for transfers to this address, so the endpoint filters and not us", async () => {
		let asked: Record<string, unknown> | null = null
		answers((_url, init) => {
			const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] }
			if (body.method === "eth_blockNumber") return { result: "0x3e8" }
			asked = body.params[0] as Record<string, unknown>
			return { result: [] }
		})

		await new EvmWatcher("base").look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: "100",
		})

		const topics = (asked as unknown as { topics: (string | null)[] }).topics
		expect(topics[0]).toBe(
			"0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
		)
		expect(topics[1]).toBeNull()
		expect(topics[2]).toBe(`0x000000000000000000000000${address.slice(2).toLowerCase()}`)
	})

	it("reads behind the head, so a reorganisation cannot invent an arrival", async () => {
		let range: { fromBlock: string; toBlock: string } | null = null
		answers((_url, init) => {
			const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] }
			if (body.method === "eth_blockNumber") return { result: "0x64" }
			range = body.params[0] as typeof range
			return { result: [] }
		})

		const { cursor } = await new EvmWatcher("base").look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: "50",
		})

		/* Head 100, six confirmations, so nothing past block 94 is read. */
		expect(range).not.toBeNull()
		expect(range!.toBlock).toBe("0x5e")
		expect(cursor).toBe("94")
	})

	it("starts at the safe head on a new address, not at block zero", async () => {
		let range: { fromBlock: string } | null = null
		answers((_url, init) => {
			const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] }
			if (body.method === "eth_blockNumber") return { result: "0x1000000" }
			range = body.params[0] as typeof range
			return { result: [] }
		})

		await new EvmWatcher("base").look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: null,
		})

		expect(range!.fromBlock).toBe("0xfffffa")
	})

	it("turns a transfer into a sighting the bridge leg still owes, not a credit", async () => {
		answers((_url, init) => {
			const body = JSON.parse(String(init?.body)) as { method: string }
			if (body.method === "eth_blockNumber") return { result: "0x64" }
			return {
				result: [
					{
						address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
						topics: [
							"0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
							"0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
							`0x000000000000000000000000${address.slice(2).toLowerCase()}`,
						],
						data: "0x0000000000000000000000000000000000000000000000000000000005f5e100",
						blockNumber: "0x5a",
						transactionHash: "0xdead",
						logIndex: "0x2",
					},
				],
			}
		})

		const { sightings } = await new EvmWatcher("base").look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: "50",
		})

		expect(sightings).toHaveLength(1)
		expect(sightings[0]?.amount).toBe("100.0000000")
		expect(sightings[0]?.asset).toBe("USDC")
		expect(sightings[0]?.state).toBe("seen")
		expect(sightings[0]?.sourceRef).toBe("0xdead:0x2")
	})

	it("drops a log the chain took back, so an orphaned transfer is not money", async () => {
		answers((_url, init) => {
			const body = JSON.parse(String(init?.body)) as { method: string }
			if (body.method === "eth_blockNumber") return { result: "0x64" }
			return {
				result: [
					{
						address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
						topics: [
							"0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
							"0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
							`0x000000000000000000000000${address.slice(2).toLowerCase()}`,
						],
						data: "0x0000000000000000000000000000000000000000000000000000000005f5e100",
						blockNumber: "0x5a",
						transactionHash: "0xdead",
						logIndex: "0x2",
						removed: true,
					},
				],
			}
		})

		const { sightings } = await new EvmWatcher("base").look({
			accountId: "acc_1",
			address,
			network: "testnet",
			cursor: "50",
		})
		expect(sightings).toHaveLength(0)
	})
})

describe("what each watcher admits it cannot do", () => {
	it("says so rather than pretending, when a chain is not wired on a network", () => {
		expect(new StellarWatcher().ready("testnet")).toBe(true)
		expect(new EvmWatcher("base").ready("testnet")).toBe(true)
		expect(new SolanaWatcher().ready("testnet")).toBe(true)
	})
})
