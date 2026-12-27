/**
 * Check every on-chain claim the README makes, against the network.
 *
 * The rules for this hackathon say that what the judges cannot confirm counts
 * as not done, so the addresses in the README should not have to be taken on
 * trust. This reads them straight out of the file, asks testnet about each
 * one, and prints what came back.
 *
 *   node server/scripts/verify-claims.mjs
 *
 * Exits non-zero if anything the README names is not actually there, so it is
 * safe to run in CI or before a submission.
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { rpc, xdr } from "@stellar/stellar-sdk"

const RPC = "https://soroban-testnet.stellar.org"
const HORIZON = "https://horizon-testnet.stellar.org"

const here = dirname(fileURLToPath(import.meta.url))
const readme = readFileSync(join(here, "..", "..", "README.md"), "utf8")

/* Strict Stellar shapes: C plus 55 base32 for a contract, G plus 55 for an
   account. Anything else in the prose is not an address and is left alone. */
const contracts = [...new Set(readme.match(/\bC[A-Z2-7]{55}\b/g) ?? [])]
const accounts = [...new Set(readme.match(/\bG[A-Z2-7]{55}\b/g) ?? [])]

const server = new rpc.Server(RPC)

async function checkContract(id) {
	try {
		/* The instance entry is what a deployment writes. If it is there, the
		   contract is deployed; if it is not, the address is a claim and
		   nothing more. */
		const entry = await server.getContractData(
			id,
			xdr.ScVal.scvLedgerKeyContractInstance(),
		)
		return { ok: true, detail: `live, ledger ${entry.lastModifiedLedgerSeq}` }
	} catch (error) {
		return { ok: false, detail: String(error?.message ?? error).slice(0, 70) }
	}
}

async function checkAccount(id) {
	const response = await fetch(`${HORIZON}/accounts/${id}`, {
		signal: AbortSignal.timeout(20000),
	})
	if (!response.ok) return { ok: false, detail: `Horizon answered ${response.status}` }
	const body = await response.json()
	const signers = body.signers ?? []
	const locked = signers.every((signer) => signer.weight === 0)
	return {
		ok: true,
		detail: locked ? "exists, issuer locked, supply final" : "exists",
	}
}

let failures = 0

console.log(`\nReading ${contracts.length} contracts and ${accounts.length} accounts out of README.md\n`)

for (const id of contracts) {
	const { ok, detail } = await checkContract(id)
	if (!ok) failures += 1
	console.log(`  ${ok ? "ok  " : "FAIL"}  ${id}  ${detail}`)
}

for (const id of accounts) {
	const { ok, detail } = await checkAccount(id)
	if (!ok) failures += 1
	console.log(`  ${ok ? "ok  " : "FAIL"}  ${id}  ${detail}`)
}

console.log(
	failures === 0
		? `\nEvery address the README names is on testnet.\n`
		: `\n${failures} of them are not. The README is wrong, not the network.\n`,
)
process.exit(failures === 0 ? 0 : 1)
