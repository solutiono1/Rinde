import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { createAccount } from "../src/accounts.js"
import { claimHandle } from "../src/handles.js"
import { provisionChainAccount } from "../src/chain-accounts.js"
import { shape as leashShape, LEASH_REFUSALS } from "../src/contracts/leash.js"
import {
	KEEPER_GRACE_SECONDS,
	PLEDGE_REFUSALS,
	PLEDGE_STAGE,
	PLEDGE_STATUS,
	shape as pledgeShape,
	statusOf,
} from "../src/contracts/pledge.js"
import { MAX_SPLIT_MEMBERS, SPLIT_REFUSALS } from "../src/contracts/split.js"
import { CONTRACTS, ContractNotHere, contractId, TOKEN, tokenId } from "../src/contracts/ids.js"
import { namesFor, nameFor, NoSuchPerson, resolvePerson } from "../src/contracts/people.js"
import { refusalFrom } from "../src/contracts/refusals.js"
import { ACTIONS } from "../src/grants.js"
import { ContractRefused, SorobanUnreachable, toStroops } from "../src/soroban.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

async function someone(handle?: string) {
	const account = await createAccount({
		email: `ada${Math.random()}@example.com`,
		password: "correct horse battery staple",
	})
	if (handle) await claimHandle(account.id, handle)
	return account.id
}

describe("where the contracts live", () => {
	it("knows the three testnet ids", () => {
		expect(contractId("leash", "testnet")).toMatch(/^C[A-Z2-7]{55}$/)
		expect(contractId("pledge", "testnet")).toMatch(/^C[A-Z2-7]{55}$/)
		expect(contractId("split", "testnet")).toMatch(/^C[A-Z2-7]{55}$/)
		expect(tokenId("testnet")).toMatch(/^C[A-Z2-7]{55}$/)
	})

	it("has no mainnet address for anything unaudited", () => {
		expect(CONTRACTS.leash.mainnet).toBeNull()
		expect(CONTRACTS.pledge.mainnet).toBeNull()
		expect(CONTRACTS.split.mainnet).toBeNull()
		expect(TOKEN.mainnet).toBeNull()
		expect(() => contractId("leash", "mainnet")).toThrow(ContractNotHere)
		expect(() => tokenId("mainnet")).toThrow(ContractNotHere)
	})

	it("says why rather than failing blank", () => {
		expect(() => contractId("pledge", "mainnet")).toThrow(/unaudited/)
	})
})

describe("turning a refusal into words", () => {
	it("reads each contract's own table", () => {
		const six = new ContractRefused("refused", 6)
		expect(refusalFrom(six, LEASH_REFUSALS)).toEqual({
			error: "That is more than the leash allows.",
		})
		expect(refusalFrom(six, SPLIT_REFUSALS)).toEqual({ error: "You are not on that split." })
		expect(refusalFrom(six, PLEDGE_REFUSALS)).toEqual({
			error: "That pledge is already settled.",
		})
	})

	it("does not invent a message for a code it has never seen", () => {
		const odd = new ContractRefused("refused", 99)
		expect(refusalFrom(odd, LEASH_REFUSALS)).toEqual({
			error: "That did not go through. Nothing moved.",
		})
	})

	it("passes a missing person and an unreachable network through", () => {
		expect(refusalFrom(new NoSuchPerson("Nobody on Rinde is called zara."), SPLIT_REFUSALS))
			.toEqual({ error: "Nobody on Rinde is called zara." })
		expect(refusalFrom(new SorobanUnreachable("down"), SPLIT_REFUSALS)).toEqual({
			error: "Could not reach Stellar just now. Nothing moved.",
		})
	})

	it("leaves anything else alone so a real bug still surfaces", () => {
		expect(refusalFrom(new TypeError("undefined is not a function"), LEASH_REFUSALS)).toBeNull()
	})

	it("covers every numbered error each contract can return", () => {
		for (const table of [LEASH_REFUSALS, PLEDGE_REFUSALS, SPLIT_REFUSALS]) {
			for (let code = 1; code <= 8; code += 1) {
				expect(table[code], `code ${code}`).toBeTruthy()
			}
		}
	})
})

describe("a leash, read back", () => {
	const raw = {
		owner: "GA".padEnd(56, "A"),
		spender: "GB".padEnd(56, "B"),
		token: "CD".padEnd(56, "C"),
		cap: toStroops("50"),
		spent: toStroops("12.5"),
		expires_at: 2_000_000_000,
		label: "Groceries",
		revoked: false,
	}

	it("works out what is left", () => {
		expect(leashShape(1, raw, 1_000).left).toBe("37.5000000")
	})

	it("calls it expired on the clock, not on the flag", () => {
		expect(leashShape(1, raw, 1_999_999_999).expired).toBe(false)
		expect(leashShape(1, raw, 2_000_000_000).expired).toBe(true)
		expect(leashShape(1, raw, 2_000_000_001).revoked).toBe(false)
	})

	it("keeps the label the owner typed", () => {
		expect(leashShape(7, raw, 1_000)).toMatchObject({ id: 7, label: "Groceries" })
	})
})

describe("a pledge, read back", () => {
	const raw = {
		owner: "GA".padEnd(56, "A"),
		token: "CD".padEnd(56, "C"),
		amount: toStroops("25"),
		goal: "Run every morning",
		witness: "GB".padEnd(56, "B"),
		forfeit_to: "GC".padEnd(56, "D"),
		deadline: 1_900_000_000,
		status: 0,
	}

	it("holds the witness back until the deadline", () => {
		expect(pledgeShape(1, raw, 1_899_999_999).resolvable).toBe(false)
		expect(pledgeShape(1, raw, 1_900_000_000).resolvable).toBe(true)
	})

	it("opens to anybody three days after that", () => {
		expect(pledgeShape(1, raw, 1_000).openToKeepersAt).toBe(1_900_000_000 + 259_200)
		expect(KEEPER_GRACE_SECONDS).toBe(259_200)
	})

	it("reads the status however the contract spells it", () => {
		expect(statusOf(0)).toBe("pending")
		expect(statusOf(1)).toBe("kept")
		expect(statusOf(2)).toBe("broken")
		expect(statusOf(3)).toBe("slashed")
		expect(statusOf("Kept")).toBe("kept")
		expect(statusOf({ tag: "Broken", values: [] })).toBe("broken")
		expect(statusOf({ Slashed: [] })).toBe("slashed")
	})

	it("falls back to pending rather than guessing", () => {
		expect(statusOf(undefined)).toBe("pending")
		expect(statusOf(42)).toBe("pending")
		expect(statusOf("nonsense")).toBe("pending")
	})

	it("has a word on screen for every status", () => {
		for (const status of PLEDGE_STATUS) expect(PLEDGE_STAGE[status]).toBeTruthy()
	})
})

describe("naming the other person", () => {
	it("takes a handle, with or without the at sign", async () => {
		const id = await someone("maya")
		const account = await provisionChainAccount(id, "stellar", "testnet")
		await expect(resolvePerson("maya", "testnet")).resolves.toMatchObject({
			handle: "maya",
			address: account.publicKey,
			rinde: true,
		})
		await expect(resolvePerson("@MAYA", "testnet")).resolves.toMatchObject({ handle: "maya" })
	})

	it("does not mint somebody a signing key because a stranger typed their handle", async () => {
		/* This used to provision on lookup, so one person searching created
		   key material for another, in their name, without their asking.
		   Somebody who has opened the app has an address already; somebody
		   who has not has nowhere to be paid, and we say so. */
		await someone("kofi")
		await expect(resolvePerson("@kofi", "testnet")).rejects.toThrow(NoSuchPerson)
	})

	it("takes a pasted address and says it is not ours", async () => {
		const stranger = "GCOVXY4Z4BAMSP4TJDYCAFSJGFE2WX3MDMCIZNAGPDYZBFXPQVPOZF2R"
		await expect(resolvePerson(stranger, "testnet")).resolves.toEqual({
			handle: null,
			address: stranger,
			rinde: false,
		})
	})

	it("refuses an empty box, a bad handle and a stranger's name", async () => {
		await expect(resolvePerson("  ", "testnet")).rejects.toThrow(NoSuchPerson)
		await expect(resolvePerson("ab", "testnet")).rejects.toThrow(/not a handle/)
		await expect(resolvePerson("he!lo", "testnet")).rejects.toThrow(/not a handle/)
		await expect(resolvePerson("@nobody", "testnet")).rejects.toThrow(/Nobody on Rinde/)
	})

	it("looks a handle up from an address, one query for a whole list", async () => {
		const one = await someone("zara")
		const two = await someone("tobi")
		const a = await provisionChainAccount(one, "stellar", "testnet")
		const b = await provisionChainAccount(two, "stellar", "testnet")
		await expect(nameFor(a.publicKey)).resolves.toBe("zara")
		await expect(namesFor([a.publicKey, b.publicKey, "GSTRANGER"])).resolves.toEqual({
			[a.publicKey]: "zara",
			[b.publicKey]: "tobi",
		})
		await expect(namesFor([])).resolves.toEqual({})
	})
})

describe("what a PIN can be spent on", () => {
	it("names every contract call that moves or grants money", () => {
		for (const action of [
			"leash.create",
			"leash.revoke",
			"leash.spend",
			"pledge.create",
			"pledge.resolve",
			"split.create",
			"split.settle",
		]) {
			expect(ACTIONS).toContain(action)
		}
	})
})

describe("the split's own limits", () => {
	it("matches the contract's cap on members", () => {
		expect(MAX_SPLIT_MEMBERS).toBe(20)
	})
})
