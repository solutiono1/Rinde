import type { Network } from "./custody/types.js"

/**
 * Talking to Stellar itself.
 *
 * Two things only, for now: fund a brand new testnet account, and read one
 * back. Everything that signs goes through the custodian, not through here,
 * so this file never sees a secret key.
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
