import type { ChainAccount } from "../chain-accounts.js"
import { ContractRefused, invoke } from "../soroban.js"
import { openTrustline, TrustlineFailed } from "../stellar.js"
import { CCTP_USDC, stellarCctp, type Attestation } from "./cctp.js"

/**
 * The last leg: turning Circle's signature into dollars on Stellar.
 *
 * One call, `mint_and_forward`, and the reason it is one call rather than two
 * is the reason the forwarder exists. It verifies the message, runs
 * `receive_message` so the USDC mints to itself, reads the hook for who the
 * money is actually for, and pays them, all inside one transaction. Any
 * failure reverts the lot, so there is no state where the mint happened and
 * the payment did not.
 *
 * Anybody may submit it. The contract's own interface takes no caller and the
 * chain confirms that: `mint_and_forward(message, attestation)` and nothing
 * else. So the person's own account submits it and pays its own fee, which
 * saves Rinde holding yet another funded key and means the only Stellar
 * signature in the corridor belongs to the person it is paying.
 *
 * Before any of that there has to be a trustline, because what CCTP mints on
 * Stellar is a classic asset wrapped in a contract and Stellar will not let an
 * account hold one it has not accepted. Without it `mint_and_forward` reverts,
 * cleanly and having lost nothing, which is still a transfer that stopped for
 * a reason we could have handled.
 */

export class DeliveryBlocked extends Error {}

export type Delivery = { hash: string; trustlineOpened: boolean }

/**
 * Makes sure the account can hold what is about to arrive.
 *
 * Separate and callable on its own, because it is also worth doing the moment
 * a burn is sent rather than only when the attestation lands: half a minute
 * of Circle's wait is a free place to put half an XLM of reserve.
 */
export async function readyToReceive(account: ChainAccount): Promise<boolean> {
	const usdc = CCTP_USDC[account.network]
	if (!usdc) {
		throw new DeliveryBlocked(
			`Stellar's CCTP USDC is not verified on ${account.network}, so nothing can be delivered there.`,
		)
	}

	try {
		return await openTrustline({
			publicKey: account.publicKey,
			keyRef: account.keyRef,
			custodian: account.custodian,
			code: "USDC",
			issuer: usdc.issuer,
			network: account.network,
		})
	} catch (error) {
		if (error instanceof TrustlineFailed) throw new DeliveryBlocked(error.message)
		throw error
	}
}

export async function deliver(input: {
	/** The person's Stellar account. It submits, and it is paid. */
	account: ChainAccount
	attestation: Attestation
	note: { ip?: string | null; userAgent?: string | null }
}): Promise<Delivery> {
	const { account, attestation } = input
	const contracts = stellarCctp(account.network)
	if (!contracts) {
		throw new DeliveryBlocked(
			`The Stellar CCTP contracts are not verified on ${account.network}.`,
		)
	}

	const trustlineOpened = await readyToReceive(account)

	const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex.replace(/^0x/, ""), "hex"))

	try {
		const hash = await invoke(
			account,
			contracts.forwarder,
			"mint_and_forward",
			[{ bytes: bytes(attestation.message) }, { bytes: bytes(attestation.attestation) }],
			{ action: "arrival.mint", ...input.note },
		)
		return { hash, trustlineOpened }
	} catch (error) {
		if (error instanceof ContractRefused) {
			/* The forwarder refusing is almost always one of three things: the
			   nonce is already used, which means somebody already delivered
			   this and the money is there; the attestation is not for this
			   chain; or it is paused. All three are worth saying rather than
			   retrying. */
			throw new DeliveryBlocked(
				`Stellar's CCTP forwarder refused the mint: ${error.message.slice(0, 300)}`,
			)
		}
		throw error
	}
}
