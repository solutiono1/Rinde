import {
	Asset,
	BASE_FEE,
	Horizon,
	Operation,
	TransactionBuilder,
	StrKey,
} from "@stellar/stellar-sdk"
import { logSigning, type ChainAccount } from "./chain-accounts.js"
import { custodian } from "./custody/index.js"
import { NETWORK_PASSPHRASE } from "./custody/local.js"
import { HORIZON, lookupAccount } from "./stellar.js"

/**
 * Sending money on Stellar, with the server holding the pen.
 *
 * The important decision in this file is that the browser never hands us a
 * transaction. It hands us a destination and an amount, and the server builds
 * the transaction from those, hashes the same values the grant was issued
 * against, and signs only if the two agree.
 *
 * The other way round, where the client builds the XDR and the server signs
 * whatever arrives, looks identical from the outside and is not the same
 * thing: the grant would say "two dollars to Ada" while the bytes said
 * anything at all. SECURITY.md section 2.3 wants the PIN to gate the action,
 * so the action has to be something the server knows, not something it is
 * told.
 */

export type PaymentIntent = {
	destination: string
	amount: string
	asset: "XLM"
}

export type PaymentProblem =
	| "destination"
	| "amount"
	| "self"
	| "unfunded"
	| "submit"

export const PAYMENT_MESSAGE: Record<PaymentProblem, string> = {
	destination: "That is not a Stellar address.",
	amount: "Enter an amount above zero.",
	self: "That is your own address.",
	unfunded: "Your Rinde address has no balance yet.",
	submit: "Stellar would not accept that payment.",
}

/**
 * The details a grant is bound to.
 *
 * Trimmed and normalised here, in one place, so the hash the gate stored and
 * the hash the signing path computes come from identical values. Anything that
 * normalises differently in two places would make every grant a coin flip.
 */
export function paymentDetails(intent: PaymentIntent) {
	return {
		destination: intent.destination.trim().toUpperCase(),
		amount: Number(intent.amount).toFixed(7),
		asset: intent.asset,
	}
}

export function checkPayment(intent: PaymentIntent, from: string): PaymentProblem | null {
	const details = paymentDetails(intent)
	if (!StrKey.isValidEd25519PublicKey(details.destination)) return "destination"
	if (details.destination === from) return "self"
	const amount = Number(details.amount)
	if (!Number.isFinite(amount) || amount <= 0) return "amount"
	return null
}

export type PaymentResult =
	| { ok: true; hash: string; createdAccount: boolean }
	| { ok: false; problem: PaymentProblem; detail: string }

/**
 * Builds, signs and submits one payment.
 *
 * An address that does not exist on Stellar yet cannot receive a payment
 * operation, so the first transfer to a new address is a create-account
 * instead. The person sending does not need to know the difference, and the
 * amount is the same either way.
 */
export async function sendPayment(
	account: ChainAccount,
	intent: PaymentIntent,
	note: { action: string; ip?: string | null; userAgent?: string | null },
): Promise<PaymentResult> {
	const details = paymentDetails(intent)
	const keeper = custodian()

	const mine = await lookupAccount(account.publicKey, account.network)
	if (!mine.exists) {
		await logSigning({
			accountId: account.accountId,
			chain: account.chain,
			network: account.network,
			action: note.action,
			custodian: keeper.name,
			outcome: "refused",
			detail: "source account not funded",
			ip: note.ip,
			userAgent: note.userAgent,
		})
		return { ok: false, problem: "unfunded", detail: PAYMENT_MESSAGE.unfunded }
	}

	const theirs = await lookupAccount(details.destination, account.network)
	const createdAccount = !theirs.exists

	const server = new Horizon.Server(HORIZON[account.network])
	const source = await server.loadAccount(account.publicKey)
	const builder = new TransactionBuilder(source, {
		fee: BASE_FEE,
		networkPassphrase: NETWORK_PASSPHRASE[account.network],
	})

	builder.addOperation(
		createdAccount
			? Operation.createAccount({
					destination: details.destination,
					startingBalance: details.amount,
				})
			: Operation.payment({
					destination: details.destination,
					asset: Asset.native(),
					amount: details.amount,
				}),
	)

	const unsigned = builder.setTimeout(60).build().toXDR()

	const signed = await keeper.sign({
		keyRef: account.keyRef,
		publicKey: account.publicKey,
		xdr: unsigned,
		network: account.network,
	})

	try {
		const response = await server.submitTransaction(
			TransactionBuilder.fromXDR(signed, NETWORK_PASSPHRASE[account.network]),
		)
		await logSigning({
			accountId: account.accountId,
			chain: account.chain,
			network: account.network,
			action: note.action,
			custodian: keeper.name,
			outcome: "signed",
			detail: response.hash,
			ip: note.ip,
			userAgent: note.userAgent,
		})
		return { ok: true, hash: response.hash, createdAccount }
	} catch (error) {
		/* Horizon says no in a structured way. The code is worth keeping in the
		   log, because "tx_insufficient_balance" and "op_no_destination" are
		   different problems and get different answers on screen. */
		const codes = (error as { response?: { data?: { extras?: { result_codes?: unknown } } } })
			.response?.data?.extras?.result_codes
		const detail = codes ? JSON.stringify(codes) : String(error)
		await logSigning({
			accountId: account.accountId,
			chain: account.chain,
			network: account.network,
			action: note.action,
			custodian: keeper.name,
			outcome: "failed",
			detail: detail.slice(0, 500),
			ip: note.ip,
			userAgent: note.userAgent,
		})
		return { ok: false, problem: "submit", detail }
	}
}
