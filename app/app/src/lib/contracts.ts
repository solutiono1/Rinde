import { xdr } from "@stellar/stellar-sdk"
import { Server } from "@stellar/stellar-sdk/rpc"

/**
 * The Rinde contracts, as deployed.
 *
 * One list, in one file, so the app never has a contract id written down in
 * two places that can disagree. The same ids are in `scaffold.yml`, which is
 * what generates the typed clients; this file is what the screens read.
 *
 * Deployed to Stellar testnet on 2026-12-15. Changing one of these means a
 * deliberate redeploy, not a build step.
 */

export const NETWORK = "testnet"

const RPC_URL = "https://soroban-testnet.stellar.org"

export const EXPLORER = "https://stellar.expert/explorer/testnet/contract"

export type RindeContract = {
	key: "account" | "leash" | "pledge" | "split" | "fund"
	name: string
	id: string
	/** One line. What it is for, not how it works. */
	what: string
}

export const CONTRACTS: RindeContract[] = [
	{
		key: "account",
		name: "Account",
		id: "CB4G6L3CHSQMPYNVHIGPKWWNRVLWXRI2EBSGNNW2DE5PGQZQJ5ZLY6IX",
		what: "Holds the keys to one account. Session keys expire and cannot change the locks.",
	},
	{
		key: "leash",
		name: "Leash",
		id: "CDQKKYMASVFBVWO44DT7BJEASD5YMXRS53CJ46MOPZLEFMDFDNGI52AS",
		what: "A capped, revocable allowance. The money stays with you until it is spent.",
	},
	{
		key: "pledge",
		name: "Pledge",
		id: "CAYSDT54HGL4LWOVECQ2HT2TANCWUDXJDRRCSVL5EN7OUYNHHUJP3UNK",
		what: "Locked funds, a witness, a deadline. Anyone can finish it if the witness goes quiet.",
	},
	{
		key: "split",
		name: "Split",
		id: "CBBN64WD22RFQZD77EMLLMJQFMV7HO4U4Z5JG6M5A34GDPMRPQFVDYMJ",
		what: "A group tab. Each person settles their own share, straight to whoever paid.",
	},
	{
		key: "fund",
		name: "Fund",
		id: "CDCT33FTZ6L4LRUEHG6MAKNCPQSDTJ4TQQO6CQ4SX4WUEUHYPH6SMEXR",
		what: "Where an idle balance earns. A testnet stand-in for BENJI, which is mainnet only.",
	},
]

/** The account contract's code, so the server can open one per person. */
export const ACCOUNT_WASM_HASH =
	"813ac81e4f96b0956e320c0bc047f16a4331566791cbd49e19816d6fb172b4f4"

export type ContractLiveness = {
	live: boolean
	/** The ledger the instance was last written in. */
	ledger: number | null
	/** The code it is running, which should be the hash we uploaded. */
	wasmHash: string | null
	/** Set when the network could not be read at all. */
	problem: string | null
}

/**
 * The hash of the code behind an instance.
 *
 * The SDK changed how it hands XDR back between major versions: a field is a
 * method on the older ones and a plain property on the newer. Reading it
 * either way is what keeps this page working whichever one is installed.
 */
function runningCode(entry: unknown): string | null {
	const field = (from: unknown, name: string): unknown => {
		const held = (from as Record<string, unknown> | null | undefined)?.[name]
		return typeof held === "function" ? (held as () => unknown).call(from) : held
	}
	const path = ["contractData", "val", "instance", "executable", "wasmHash"]
	const hash = path.reduce(field, entry)
	return hash instanceof Uint8Array ? Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("") : null
}

/**
 * Reads a contract's own instance entry off the ledger.
 *
 * This is the cheapest honest proof that something is deployed: no signing, no
 * funded account, no simulation. Either the ledger holds an instance at that
 * address or it does not.
 */
export async function readLiveness(id: string): Promise<ContractLiveness> {
	try {
		const server = new Server(RPC_URL)
		const entry = await server.getContractData(
			/* The string, not an Address. The bundler can hand this file and the
			   RPC client two copies of that class, and the client then refuses
			   an object it does not recognise as its own. */
			id,
			xdr.ScVal.scvLedgerKeyContractInstance(),
		)

		const wasmHash = runningCode(entry.val)

		return {
			live: true,
			ledger: entry.lastModifiedLedgerSeq ?? null,
			wasmHash,
			problem: null,
		}
	} catch (error) {
		/* A missing instance and an unreachable network are different answers
		   and the screen says which. Reporting "not deployed" because the
		   internet was down would be a lie. */
		const message = error instanceof Error ? error.message : String(error)
		if (/not found|notfound|missing/i.test(message)) {
			return { live: false, ledger: null, wasmHash: null, problem: null }
		}
		return { live: false, ledger: null, wasmHash: null, problem: message }
	}
}
