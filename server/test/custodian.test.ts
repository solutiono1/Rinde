import {
	Account,
	Asset,
	BASE_FEE,
	Keypair,
	Operation,
	TransactionBuilder,
} from "@stellar/stellar-sdk"
import { describe, expect, it } from "vitest"
import { LocalCustodian, NETWORK_PASSPHRASE } from "../src/custody/local.js"
import { TurnkeyCustodian, turnkeyConfigured } from "../src/custody/turnkey.js"
import { CustodianUnavailable, type Custodian } from "../src/custody/types.js"

/**
 * The custodian, offline.
 *
 * Nothing here touches Stellar's servers. A keypair, a transaction built
 * against a made up sequence number, and a signature checked with the public
 * key: that is enough to know the signing path is real rather than a stub.
 */

const keeper: Custodian = new LocalCustodian()

function transactionFor(publicKey: string) {
	return new TransactionBuilder(new Account(publicKey, "0"), {
		fee: BASE_FEE,
		networkPassphrase: NETWORK_PASSPHRASE.testnet,
	})
		.addOperation(
			Operation.payment({
				destination: Keypair.random().publicKey(),
				asset: Asset.native(),
				amount: "1.0000000",
			}),
		)
		.setTimeout(60)
		.build()
}

describe("the local custodian", () => {
	it("hands back a real Stellar address", async () => {
		const key = await keeper.provision("acct_1", "stellar", "testnet")
		expect(key.publicKey).toMatch(/^G[A-Z2-7]{55}$/)
		expect(key.keyRef).not.toContain(key.publicKey)
	})

	it("produces a signature the public key verifies", async () => {
		const key = await keeper.provision("acct_1", "stellar", "testnet")
		const tx = transactionFor(key.publicKey)

		const signed = await keeper.sign({
			keyRef: key.keyRef,
			publicKey: key.publicKey,
			xdr: tx.toXDR(),
			network: "testnet",
		})

		const back = TransactionBuilder.fromXDR(signed, NETWORK_PASSPHRASE.testnet)
		expect(back.signatures).toHaveLength(1)
		expect(
			Keypair.fromPublicKey(key.publicKey).verify(
				back.hash(),
				back.signatures[0]!.signature as unknown as Buffer,
			),
		).toBe(true)
	})

	it("refuses when the row and the key disagree", async () => {
		const mine = await keeper.provision("acct_1", "stellar", "testnet")
		const other = await keeper.provision("acct_2", "stellar", "testnet")
		const tx = transactionFor(mine.publicKey)

		await expect(
			keeper.sign({
				keyRef: other.keyRef,
				publicKey: mine.publicKey,
				xdr: tx.toXDR(),
				network: "testnet",
			}),
		).rejects.toBeInstanceOf(CustodianUnavailable)
	})

	it("refuses a key reference that was tampered with", async () => {
		const key = await keeper.provision("acct_1", "stellar", "testnet")
		const [iv, tag, body] = key.keyRef.split(".")
		const tail = body!.slice(-2) === "00" ? "01" : "00"
		const tx = transactionFor(key.publicKey)

		await expect(
			keeper.sign({
				keyRef: `${iv}.${tag}.${body!.slice(0, -2)}${tail}`,
				publicKey: key.publicKey,
				xdr: tx.toXDR(),
				network: "testnet",
			}),
		).rejects.toThrow()
	})

	it("signs testnet and mainnet under different passphrases", () => {
		expect(NETWORK_PASSPHRASE.testnet).not.toBe(NETWORK_PASSPHRASE.mainnet)
	})
})

describe("the Turnkey custodian", () => {
	it("is not configured, and says so rather than pretending", async () => {
		expect(turnkeyConfigured()).toBe(false)
		const turnkey: Custodian = new TurnkeyCustodian()
		expect(turnkey.configured).toBe(false)
		await expect(
			turnkey.provision("acct_1", "stellar", "testnet"),
		).rejects.toBeInstanceOf(CustodianUnavailable)
		await expect(
			turnkey.sign({ keyRef: "x", publicKey: "G", xdr: "x", network: "testnet" }),
		).rejects.toBeInstanceOf(CustodianUnavailable)
	})
})
