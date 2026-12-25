/**
 * Keeps the deployed testnet contracts alive.
 *
 * Soroban charges rent. A contract whose rent runs out is archived, and a page
 * that points at it then points at nothing. This reads how long each contract
 * and its code have left, and extends the ones that need it.
 *
 *   node scripts/extend-ttl.mjs            reads only, moves nothing
 *   node scripts/extend-ttl.mjs --extend   pays the rent on testnet
 *
 * Anybody may pay a contract's rent, so this needs no Rinde key. It makes a
 * throwaway testnet account, funds it from friendbot, and forgets it.
 */
import {
	BASE_FEE,
	Contract,
	Keypair,
	Networks,
	Operation,
	SorobanDataBuilder,
	TransactionBuilder,
	rpc,
	xdr,
} from "@stellar/stellar-sdk"

const CONTRACTS = {
	account: "CB4G6L3CHSQMPYNVHIGPKWWNRVLWXRI2EBSGNNW2DE5PGQZQJ5ZLY6IX",
	leash: "CDQKKYMASVFBVWO44DT7BJEASD5YMXRS53CJ46MOPZLEFMDFDNGI52AS",
	pledge: "CAYSDT54HGL4LWOVECQ2HT2TANCWUDXJDRRCSVL5EN7OUYNHHUJP3UNK",
	split: "CBBN64WD22RFQZD77EMLLMJQFMV7HO4U4Z5JG6M5A34GDPMRPQFVDYMJ",
	fund: "CDCT33FTZ6L4LRUEHG6MAKNCPQSDTJ4TQQO6CQ4SX4WUEUHYPH6SMEXR",
}

/** A ledger closes about every five seconds. */
const LEDGERS_PER_DAY = 17_280
const WANT_DAYS = Number(process.env.TTL_DAYS ?? 90)
const extend = process.argv.includes("--extend")

const server = new rpc.Server("https://soroban-testnet.stellar.org")

async function entriesFor(id) {
	const instance = new Contract(id).getFootprint()
	const found = (await server.getLedgerEntries(instance)).entries[0]
	if (!found) return null
	/* Version 17 of the SDK hands these back as plain properties. */
	const { wasmHash } = found.val.contractData.val.instance.executable
	const code = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: wasmHash }))
	const codeEntry = (await server.getLedgerEntries(code)).entries[0]
	return [
		{ what: "instance", key: instance, until: found.liveUntilLedgerSeq },
		{ what: "code", key: code, until: codeEntry?.liveUntilLedgerSeq ?? 0 },
	]
}

const days = (until, now) => ((until - now) / LEDGERS_PER_DAY).toFixed(1)

async function main() {
	const now = (await server.getLatestLedger()).sequence
	const due = []
	for (const [name, id] of Object.entries(CONTRACTS)) {
		const entries = await entriesFor(id)
		if (!entries) {
			console.log(`${name}: not on the ledger`)
			continue
		}
		for (const entry of entries) {
			const left = Number(days(entry.until, now))
			console.log(`${name} ${entry.what}: ${left} days left`)
			if (left < 0) console.log(`  archived, needs a restore before it can be extended`)
			else if (left < WANT_DAYS - 1) due.push({ name, ...entry })
		}
	}
	if (due.length === 0) return console.log("Nothing is due.")

	const payer = Keypair.random()
	const funded = await fetch(`https://friendbot.stellar.org?addr=${payer.publicKey()}`)
	if (!funded.ok) throw new Error(`friendbot answered ${funded.status}`)
	for (let i = 0; i < 20; i++) {
		if (await server.getAccount(payer.publicKey()).catch(() => null)) break
		await new Promise((r) => setTimeout(r, 1000))
	}

	for (const entry of due) {
		const tx = new TransactionBuilder(await server.getAccount(payer.publicKey()), {
			fee: BASE_FEE,
			networkPassphrase: Networks.TESTNET,
		})
			.addOperation(
				Operation.extendFootprintTtl({ extendTo: WANT_DAYS * LEDGERS_PER_DAY }),
			)
			.setSorobanData(new SorobanDataBuilder().setReadOnly([entry.key]).build())
			.setTimeout(60)
			.build()

		const simulated = await server.simulateTransaction(tx)
		if (rpc.Api.isSimulationError(simulated)) {
			console.log(`${entry.name} ${entry.what}: ${simulated.error}`)
			process.exitCode = 1
			continue
		}
		const cost = Number(simulated.minResourceFee) / 1e7
		console.log(`${entry.name} ${entry.what}: ${cost.toFixed(4)} XLM for ${WANT_DAYS} days`)
		if (!extend) continue

		const ready = rpc.assembleTransaction(tx, simulated).build()
		ready.sign(payer)
		const sent = await server.sendTransaction(ready)
		const done = await server.pollTransaction(sent.hash, { attempts: 20 })
		console.log(`  ${done.status} ${sent.hash}`)
		if (done.status !== "SUCCESS") process.exitCode = 1
	}
	if (!extend) console.log("Read only. Pass --extend to pay it.")
}

await main()
