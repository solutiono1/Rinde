import { afterEach, describe, expect, it } from "vitest"
import { custodian, custodianFor, resetCustodian } from "../src/custody/index.js"
import {
	readKeyRef,
	recoveryId,
	signatureBytes,
	turnkeyConfigured,
} from "../src/custody/turnkey.js"

/**
 * Custody, and who is allowed to sign for what.
 *
 * The test that matters most here is the last one. Configuring Turnkey used to
 * reroute every account onto it, including accounts whose keys a different
 * custodian had generated, which would have broken every signature in the
 * product the moment the credentials were set.
 */

const KEYS = ["TURNKEY_ORGANIZATION_ID", "TURNKEY_API_PUBLIC_KEY", "TURNKEY_API_PRIVATE_KEY"]

function withTurnkey() {
	for (const key of KEYS) process.env[key] = `test-${key}`
	resetCustodian()
}

afterEach(() => {
	for (const key of KEYS) delete process.env[key]
	resetCustodian()
})

describe("turnkey key references", () => {
	it("splits a reference into the organization and the address", () => {
		const { organizationId, address } = readKeyRef("sub-org-1:GABC")
		expect(organizationId).toBe("sub-org-1")
		expect(address).toBe("GABC")
	})

	it("refuses a reference the local custodian wrote", () => {
		/* The local custodian's reference is iv.tag.ciphertext, all hex, with
		   no colon in it. Turnkey must not try to sign for one. */
		expect(() => readKeyRef("aabb.ccdd.eeff")).toThrow()
	})

	it("refuses a reference with an empty half", () => {
		expect(() => readKeyRef(":GABC")).toThrow()
		expect(() => readKeyRef("sub-org-1:")).toThrow()
	})

	it("keeps a colon that appears inside the address", () => {
		expect(readKeyRef("org:a:b").address).toBe("a:b")
	})
})

describe("turnkey signatures", () => {
	it("joins r and s into 64 bytes", () => {
		const r = "11".repeat(32)
		const s = "22".repeat(32)
		expect(signatureBytes(r, s)).toHaveLength(64)
	})

	it("pads a short component rather than trusting it", () => {
		/* A signature one byte short is not a weaker signature, it is a
		   different one, and it fails verification somewhere far away. */
		const bytes = signatureBytes("ff", "ee")
		expect(bytes).toHaveLength(64)
		expect(bytes.subarray(0, 32).toString("hex")).toBe(`${"00".repeat(31)}ff`)
	})

	it("accepts components with or without 0x", () => {
		const withPrefix = signatureBytes(`0x${"11".repeat(32)}`, `0x${"22".repeat(32)}`)
		const without = signatureBytes("11".repeat(32), "22".repeat(32))
		expect(withPrefix.toString("hex")).toBe(without.toString("hex"))
	})
})

describe("the recovery id", () => {
	it("reads the 00 and 01 Turnkey documents", () => {
		expect(recoveryId("00")).toBe(0)
		expect(recoveryId("01")).toBe(1)
	})

	it("reads 27 and 28, which is the other way ECDSA writes it", () => {
		/* A 27 passed straight through as a parity bit serializes fine and
		   then recovers to the wrong address. */
		expect(recoveryId("1b")).toBe(0)
		expect(recoveryId("1c")).toBe(1)
	})

	it("refuses anything else rather than truncating it into looking valid", () => {
		expect(() => recoveryId("ff")).toThrow()
		expect(() => recoveryId("")).toThrow()
	})
})

describe("choosing a custodian", () => {
	it("is not configured until all three credentials exist", () => {
		expect(turnkeyConfigured()).toBe(false)
		process.env.TURNKEY_ORGANIZATION_ID = "one"
		process.env.TURNKEY_API_PUBLIC_KEY = "two"
		expect(turnkeyConfigured()).toBe(false)
		process.env.TURNKEY_API_PRIVATE_KEY = "three"
		expect(turnkeyConfigured()).toBe(true)
	})

	it("provisions new keys with Turnkey once it is configured", () => {
		withTurnkey()
		expect(custodian().name).toBe("turnkey")
	})

	it("provisions with the local custodian when Turnkey is absent", () => {
		resetCustodian()
		expect(custodian().name).toBe("local-dev")
	})

	it("refuses a custodian name it does not know", () => {
		expect(() => custodianFor("vault")).toThrow()
	})

	it("still signs a local key with the local custodian after Turnkey is configured", () => {
		/* The regression. An account provisioned before Turnkey existed has
		   its key wrapped on this server, and Turnkey cannot sign for it. If
		   this returns "turnkey" then every existing account is bricked. */
		withTurnkey()
		expect(custodian().name).toBe("turnkey")
		expect(custodianFor("local-dev").name).toBe("local-dev")
		expect(custodianFor("turnkey").name).toBe("turnkey")
	})
})
