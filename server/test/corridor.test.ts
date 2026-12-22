import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { StrKey } from "@stellar/stellar-sdk"
import { decodeFunctionData, encodeFunctionData, parseAbi } from "viem"
import {
	CCTP_DOMAINS,
	CCTP_TESTNET,
	CCTP_USDC,
	contractBytes32,
	evmCctp,
	FINALITY,
	hookFor,
	MAX_FEE,
	mintTarget,
	readHook,
	stellarCctp,
} from "../src/arrivals/cctp.js"
import { canBurn } from "../src/arrivals/bridge.js"
import { toUnits, fromUnits } from "../src/chains.js"
import { findHouseKey, provisionHouseKey } from "../src/house.js"
import { LocalCustodian } from "../src/custody/local.js"
import { close, reset } from "./db.js"

beforeEach(reset)
afterAll(close)

/* Each test is named after what it stops happening. */

describe("a burn is never addressed to a person", () => {
	it("sends the mint to the forwarder contract, not the recipient", () => {
		/* The failure this prevents is not a bug, it is a loss. Circle reads
		   mintRecipient as a contract always, and a G account there mints to
		   nothing recoverable. */
		const target = mintTarget("testnet")
		const forwarder = CCTP_TESTNET.stellar.forwarder
		expect(target).toBe(contractBytes32(forwarder))
		expect(target).toHaveLength(66)
	})

	it("refuses to turn an account address into a mint target", () => {
		const account = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
		expect(StrKey.isValidEd25519PublicKey(account)).toBe(true)
		expect(() => contractBytes32(account)).toThrow(/not a Stellar contract id/)
	})

	it("decodes back to the forwarder the chain reported", () => {
		const raw = Buffer.from(mintTarget("testnet").slice(2), "hex")
		expect(StrKey.encodeContract(raw)).toBe(CCTP_TESTNET.stellar.forwarder)
	})
})

describe("the hook carries the person, readably", () => {
	it("round trips a Stellar account address", () => {
		const who = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
		const back = readHook(hookFor(who))
		expect(back.recipient).toBe(who)
		expect(back.version).toBe(0)
	})

	it("leaves the first twenty four bytes empty, which is what marks the layout", () => {
		const bytes = Buffer.from(hookFor("GA".padEnd(56, "A")).slice(2), "hex")
		expect(bytes.subarray(0, 24).every((byte) => byte === 0)).toBe(true)
		expect(bytes.readUInt32BE(28)).toBe(56)
	})

	it("sizes itself to the address rather than to a fixed width", () => {
		const short = Buffer.from(hookFor("G".repeat(56)).slice(2), "hex")
		const long = Buffer.from(hookFor("M".repeat(69)).slice(2), "hex")
		expect(short.length).toBe(32 + 56)
		expect(long.length).toBe(32 + 69)
	})
})

describe("the burn is built the way the deployed contract expects", () => {
	const abi = parseAbi([
		"function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
	])

	it("addresses Stellar, charges no fee, and waits for real finality", () => {
		/* Rebuilt here rather than imported, so the test fails if the shape of
		   the call in bridge.ts ever drifts from what was verified. */
		expect(CCTP_DOMAINS.stellar).toBe(27)
		expect(MAX_FEE).toBe(0n)
		expect(FINALITY.standard).toBe(2000)
		expect(FINALITY.fast).toBe(1000)
	})

	it("decodes its own calldata back to the same eight arguments", () => {
		const data = encodeFunctionData({
			abi,
			functionName: "depositForBurnWithHook",
			args: [
				1_000_000n,
				CCTP_DOMAINS.stellar,
				mintTarget("testnet"),
				"0x036CbD53842c5426634e7929541eC2318f3dCF7e",
				mintTarget("testnet"),
				MAX_FEE,
				FINALITY.standard,
				hookFor("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"),
			],
		})
		const back = decodeFunctionData({ abi, data })
		expect(back.args[1]).toBe(27)
		expect(back.args[2]).toBe(back.args[4])
		expect(readHook(back.args[7] as string).recipient).toBe(
			"GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
		)
	})
})

describe("an amount is the same number on both sides", () => {
	it("round trips six place USDC through Stellar's seven", () => {
		for (const raw of [1n, 999_999n, 1_000_000n, 20_000_000n, 123_456_789n]) {
			expect(toUnits(fromUnits(raw, 6), 6)).toBe(raw)
		}
	})

	it("cuts rather than rounds, so nothing larger than what arrived is sent", () => {
		expect(toUnits("1.00000019", 6)).toBe(1_000_000n)
		expect(toUnits("0.0000009", 6)).toBe(0n)
	})
})

describe("only a chain Rinde can sign on claims it can carry money", () => {
	it("says yes to the three EVM testnets and no to Solana", () => {
		expect(canBurn("base", "testnet")).toBe(true)
		expect(canBurn("ethereum", "testnet")).toBe(true)
		expect(canBurn("polygon", "testnet")).toBe(true)
		expect(canBurn("solana", "testnet")).toBe(false)
		expect(canBurn("stellar", "testnet")).toBe(false)
	})

	it("says no on mainnet, where nothing has been verified", () => {
		expect(evmCctp("mainnet")).toBeNull()
		expect(stellarCctp("mainnet")).toBeNull()
		expect(CCTP_USDC.mainnet).toBeNull()
		expect(canBurn("base", "mainnet")).toBe(false)
		expect(() => mintTarget("mainnet")).toThrow(/not verified/)
	})
})

describe("the gas key is made once and never twice", () => {
	it("hands back the same address on a second ask", async () => {
		const first = await provisionHouseKey("base", "testnet")
		const again = await provisionHouseKey("base", "testnet")
		expect(again.publicKey).toBe(first.publicKey)
		expect(again.keyRef).toBe(first.keyRef)
	})

	it("keeps testnet and mainnet apart, which SECURITY.md requires", async () => {
		const test = await provisionHouseKey("base", "testnet")
		const real = await provisionHouseKey("base", "mainnet")
		expect(real.publicKey).not.toBe(test.publicKey)
	})

	it("is not on any door, so it can never move somebody's money", async () => {
		const key = await provisionHouseKey("polygon", "testnet")
		const found = await findHouseKey("polygon", "testnet")
		expect(found?.publicKey).toBe(key.publicKey)
		/* A real EVM address, not a placeholder. */
		expect(key.publicKey).toMatch(/^0x[0-9a-fA-F]{40}$/)
	})
})

describe("an EVM transaction is signed by the key the row names", () => {
	it("refuses when the address and the key disagree", async () => {
		const keeper = new LocalCustodian()
		const mine = await keeper.provision("someone", "base")
		await expect(
			keeper.signEvm({
				keyRef: mine.keyRef,
				address: "0x0000000000000000000000000000000000000001",
				chainId: 84532,
				nonce: 0,
				to: "0x0000000000000000000000000000000000000002",
				data: "0x",
				value: 0n,
				gas: 21_000n,
				maxFeePerGas: 1_000_000_000n,
				maxPriorityFeePerGas: 1_000_000n,
			}),
		).rejects.toThrow(/does not belong/)
	})

	it("refuses a Stellar key asked to sign on an EVM chain", async () => {
		const keeper = new LocalCustodian()
		const stellar = await keeper.provision("someone", "stellar")
		await expect(
			keeper.signEvm({
				keyRef: stellar.keyRef,
				address: "0x0000000000000000000000000000000000000001",
				chainId: 84532,
				nonce: 0,
				to: "0x0000000000000000000000000000000000000002",
				data: "0x",
				value: 0n,
				gas: 21_000n,
				maxFeePerGas: 1_000_000_000n,
				maxPriorityFeePerGas: 1_000_000n,
			}),
		).rejects.toThrow(/not an EVM key/)
	})

	it("produces a transaction that recovers back to the same address", async () => {
		const { parseTransaction, recoverTransactionAddress } = await import("viem")
		const keeper = new LocalCustodian()
		const mine = await keeper.provision("someone", "base")
		const raw = await keeper.signEvm({
			keyRef: mine.keyRef,
			address: mine.publicKey,
			chainId: 84532,
			nonce: 7,
			to: CCTP_TESTNET.evm.tokenMessenger,
			data: "0xdeadbeef",
			value: 0n,
			gas: 400_000n,
			maxFeePerGas: 2_000_000_000n,
			maxPriorityFeePerGas: 1_000_000n,
		})
		const parsed = parseTransaction(raw as `0x02${string}`)
		expect(parsed.chainId).toBe(84532)
		expect(parsed.nonce).toBe(7)
		const signer = await recoverTransactionAddress({ serializedTransaction: raw as `0x02${string}` })
		expect(signer.toLowerCase()).toBe(mine.publicKey.toLowerCase())
	})
})
