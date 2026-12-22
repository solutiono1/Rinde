import { one } from "./db.js"
import { custodian } from "./custody/index.js"
import type { Chain, Network } from "./custody/types.js"

/**
 * Rinde's own key on a chain, for paying gas nobody else should have to.
 *
 * A person is paid in dollars on Base. Carrying those dollars to Stellar is a
 * transaction on Base, and a transaction on Base costs ETH. Asking the person
 * to hold ETH so they can be paid in dollars is the exact friction Rinde
 * exists to remove, so Rinde pays instead, out of one key per chain.
 *
 * The key is made on first ask and never again, the same discipline as a
 * door, and it goes through the same custodian. What it can do is bounded by
 * what is on it: a gas float. It is on no door, holds no USDC, and signs
 * nothing that moves a person's money.
 *
 * Topping it up is a human job. `GET /v1/arrivals/corridor` reports the
 * address and what is on it so that job is visible rather than discovered
 * when a transfer stops.
 */

export type HouseKey = {
	chain: Chain
	network: Network
	publicKey: string
	custodian: string
	keyRef: string
}

type Row = {
	chain: string
	network: string
	public_key: string
	custodian: string
	key_ref: string
}

function toKey(row: Row): HouseKey {
	return {
		chain: row.chain as Chain,
		network: row.network as Network,
		publicKey: row.public_key,
		custodian: row.custodian,
		keyRef: row.key_ref,
	}
}

export async function findHouseKey(chain: Chain, network: Network): Promise<HouseKey | null> {
	const row = await one<Row>(
		`select chain, network, public_key, custodian, key_ref
		 from house_keys where chain = $1 and network = $2`,
		[chain, network],
	)
	return row ? toKey(row) : null
}

/**
 * The house key for this chain, made once.
 *
 * Idempotent against the primary key, exactly like `provisionChainAccount`,
 * because two arrivals landing at the same moment both come through here and
 * only one key may win. The loser's key is dropped rather than stored, so a
 * chain never ends up with two house addresses and an operator never has to
 * work out which one to fund.
 */
export async function provisionHouseKey(
	chain: Chain,
	network: Network,
): Promise<HouseKey> {
	const existing = await findHouseKey(chain, network)
	if (existing) return existing

	const keeper = custodian()
	/* The custodian wants an account id for its own records. This key belongs
	   to no account, so it is named for what it is. */
	const provisioned = await keeper.provision(`house:${chain}:${network}`, chain, network)

	const row = await one<Row>(
		`insert into house_keys (chain, network, public_key, custodian, key_ref)
		 values ($1, $2, $3, $4, $5)
		 on conflict (chain, network) do nothing
		 returning chain, network, public_key, custodian, key_ref`,
		[chain, network, provisioned.publicKey, keeper.name, provisioned.keyRef],
	)
	if (row) return toKey(row)

	const settled = await findHouseKey(chain, network)
	if (!settled) throw new Error("Could not read back the house key.")
	return settled
}
