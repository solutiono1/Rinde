import {
	Account,
	Asset,
	BASE_FEE,
	Operation,
	TransactionBuilder,
} from "@stellar/stellar-sdk"
import { custodian } from "./custody/index.js"
import { NETWORK_PASSPHRASE } from "./custody/local.js"
import type { Network } from "./custody/types.js"

/**
 * Talking to Stellar itself, the classic way.
 *
 * Reading an account, funding a new one on testnet, and saying yes to an
 * asset. Contract calls are `soroban.ts`; these are the three things that are
 * ledger operations rather than contract invocations.
 *
 * Nothing here holds a secret key. The one operation that needs a signature
 * gets it from the custodian, the same as every other signature in the
 * system, so there is still exactly one thing in Rinde that can sign.
 */

export const HORIZON: Record<Network, string> = {
	testnet: "https://horizon-testnet.stellar.org",
	mainnet: "https://horizon.stellar.org",
}

const FRIENDBOT = "https://friendbot.stellar.org"

/** How long we wait on the network before giving up and saying so. */
const TIMEOUT_MS = 15_000

async function get(url: string) {
	return fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
}

export type Balance = { asset: string; amount: string }

export type StellarAccount = {
	publicKey: string
	exists: boolean
	balances: Balance[]
}

/**
 * Reads an account off Horizon.
 *
 * A 404 is not an error. On Stellar an address exists only once something has
 * funded it, so a fresh key legitimately answers 404 and that is what
 * `exists: false` means.
 */
export async function lookupAccount(
	publicKey: string,
	network: Network,
): Promise<StellarAccount> {
	const response = await get(`${HORIZON[network]}/accounts/${publicKey}`)
	if (response.status === 404) return { publicKey, exists: false, balances: [] }
	if (!response.ok) throw new Error(`Horizon answered ${response.status}.`)

	const body = (await response.json()) as {
		balances?: { balance: string; asset_type: string; asset_code?: string }[]
	}
	return {
		publicKey,
		exists: true,
		balances: (body.balances ?? []).map((entry) => ({
			asset: entry.asset_type === "native" ? "XLM" : (entry.asset_code ?? "?"),
			amount: entry.balance,
		})),
	}
}

export class FundingFailed extends Error {}

/**
 * Friendbot, the testnet faucet.
 *
 * Mainnet has no faucet, so there is nothing here to extend later: funding a
 * real account is somebody sending it money, which is the arrival router in
 * step 6, not this.
 *
 * Friendbot answers 400 when the account already exists. That is a success as
 * far as we are concerned, because the thing we wanted is true.
 */
export async function fundOnTestnet(publicKey: string) {
	const response = await get(`${FRIENDBOT}?addr=${encodeURIComponent(publicKey)}`)
	if (response.ok) return

	const body = await response.text().catch(() => "")
	if (response.status === 400 && body.includes("op_already_exists")) return

	const existing = await lookupAccount(publicKey, "testnet").catch(() => null)
	if (existing?.exists) return

	throw new FundingFailed(`Friendbot answered ${response.status}.`)
}

/* --------------------------------------------------------------- trustlines */

/**
 * Whether this account can hold a particular classic asset.
 *
 * Stellar will not let an account receive an asset it has not said yes to
 * first, which is a feature, and which becomes a problem the moment something
 * else tries to pay it. CCTP mints Stellar USDC as a classic asset wrapped in
 * a contract, so the mint fails unless this is already true. It fails cleanly,
 * and the whole transfer reverts rather than losing anything, but a transfer
 * that reverts for a reason we could have prevented is not an acceptable way
 * for somebody to find out.
 */
export async function hasTrustline(
	publicKey: string,
	code: string,
	issuer: string,
	network: Network,
) {
	const response = await get(`${HORIZON[network]}/accounts/${publicKey}`)
	if (response.status === 404) return false
	if (!response.ok) throw new Error(`Horizon answered ${response.status}.`)

	const body = (await response.json()) as {
		balances?: { asset_code?: string; asset_issuer?: string }[]
	}
	return (body.balances ?? []).some(
		(entry) => entry.asset_code === code && entry.asset_issuer === issuer,
	)
}

export class TrustlineFailed extends Error {}

/**
 * Says yes to an asset, once.
 *
 * Returns whether this call is what opened it, so a caller can tell a quiet
 * no-op from real work. The limit is left at the maximum: a cap here would be
 * a number nobody chose that silently refuses a large arrival later.
 *
 * It costs half an XLM of reserve, which is why it is not done for every asset
 * on sight. It happens when an arrival is actually on its way.
 */
export async function openTrustline(input: {
	publicKey: string
	keyRef: string
	code: string
	issuer: string
	network: Network
}): Promise<boolean> {
	if (await hasTrustline(input.publicKey, input.code, input.issuer, input.network)) {
		return false
	}

	const read = await get(`${HORIZON[input.network]}/accounts/${input.publicKey}`)
	if (!read.ok) throw new TrustlineFailed(`Horizon answered ${read.status}.`)
	const { sequence } = (await read.json()) as { sequence: string }

	const source = new Account(input.publicKey, sequence)
	const tx = new TransactionBuilder(source, {
		fee: (Number(BASE_FEE) * 10).toString(),
		networkPassphrase: NETWORK_PASSPHRASE[input.network],
	})
		.addOperation(Operation.changeTrust({ asset: new Asset(input.code, input.issuer) }))
		.setTimeout(60)
		.build()

	const signed = await custodian().sign({
		keyRef: input.keyRef,
		publicKey: input.publicKey,
		xdr: tx.toXDR(),
		network: input.network,
	})

	const sent = await fetch(`${HORIZON[input.network]}/transactions`, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ tx: signed }),
		signal: AbortSignal.timeout(TIMEOUT_MS * 2),
	})
	if (!sent.ok) {
		const detail = await sent.text().catch(() => "")
		throw new TrustlineFailed(`Horizon refused the trustline: ${detail.slice(0, 300)}`)
	}
	return true
}
