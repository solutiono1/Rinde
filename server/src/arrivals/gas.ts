import { chainInfo } from "../chains.js"
import type { Chain, Network } from "../custody/types.js"
import { findHouseKey, provisionHouseKey } from "../house.js"
import { nativeBalance, planTransaction, receiptFor, sendTransaction } from "./evm.js"

/**
 * Putting enough gas on a door to get the money out of it.
 *
 * A door on Base holds USDC. Burning that USDC costs ETH. The person being
 * paid should not have to hold ETH, so Rinde sends the door exactly what the
 * next call needs, out of the house key, and the door spends it at once.
 *
 * Exactly, and not generously, on purpose. Gas left on a door is gas Rinde
 * cannot get back without another transaction, and a door is an address a
 * person never looks at. A small over-send covers the fee moving between
 * blocks; anything more is money parked where nobody can see it.
 */

/** A plain value transfer costs this, on every EVM chain, always. */
const TRANSFER_GAS = 21_000n

/**
 * How much more than the estimate to send.
 *
 * The base fee can rise between the moment the door is funded and the moment
 * it spends, and a door one wei short of its own gas is a transfer that stops
 * for the most annoying possible reason. A quarter on top is pennies on a
 * testnet and still pennies on Base.
 */
const HEADROOM_NUMERATOR = 5n
const HEADROOM_DENOMINATOR = 4n

export type Fuelling =
	| { ok: true; topped: false }
	| { ok: true; topped: true; hash: string; sent: bigint }
	| { ok: false; why: string }

export async function fuelDoor(input: {
	chain: Chain
	network: Network
	door: string
	/** What the door's next transaction will cost at its fee cap, in wei. */
	needs: bigint
}): Promise<Fuelling> {
	const info = chainInfo(input.chain)
	const url = info.rpc[input.network]
	if (!url) return { ok: false, why: `${info.label} has no endpoint on ${input.network}.` }

	const want = (input.needs * HEADROOM_NUMERATOR) / HEADROOM_DENOMINATOR
	const has = await nativeBalance(url, input.door)
	if (has >= want) return { ok: true, topped: false }

	const short = want - has
	const house = (await findHouseKey(input.chain, input.network))
		?? (await provisionHouseKey(input.chain, input.network))

	const onHouse = await nativeBalance(url, house.publicKey)
	const top = {
		chain: input.chain,
		network: input.network,
		keyRef: house.keyRef,
			custodian: house.custodian,
		address: house.publicKey,
		to: input.door,
		data: "0x" as const,
		value: short,
		gasFallback: TRANSFER_GAS,
	}
	const plan = await planTransaction(top)

	if (onHouse < plan.budget) {
		/* Naming the address is the whole point of this message. An operator
		   who reads "out of gas" has to go and find out where to send it; one
		   who reads the address can fix it in a minute. */
		return {
			ok: false,
			why: `Rinde's gas key on ${info.label} is empty. It holds ${onHouse} and needs ${plan.budget} to fuel this transfer. Top up ${house.publicKey}.`,
		}
	}

	const hash = await sendTransaction(top, plan)

	const receipt = await receiptFor(url, hash)
	if (!receipt) return { ok: false, why: `The gas top-up ${hash} has not been mined yet.` }
	if (!receipt.ok) return { ok: false, why: `The gas top-up ${hash} failed on chain.` }

	return { ok: true, topped: true, hash, sent: short }
}

/**
 * What an operator needs to know, without having to ask the chain themselves.
 *
 * Returned by the corridor endpoint so an empty gas key is something somebody
 * sees before a transfer stops, rather than after. It makes the key if there
 * is not one yet, because an address that does not exist cannot be topped up
 * and reporting null would be reporting nothing anybody can act on.
 */
export async function houseStanding(chain: Chain, network: Network) {
	const info = chainInfo(chain)
	const url = info.rpc[network]
	const house = await provisionHouseKey(chain, network)
	if (!url) return { chain, label: info.label, address: house.publicKey, balance: null }

	try {
		const balance = await nativeBalance(url, house.publicKey)
		return { chain, label: info.label, address: house.publicKey, balance: balance.toString() }
	} catch {
		return { chain, label: info.label, address: house.publicKey, balance: null }
	}
}
