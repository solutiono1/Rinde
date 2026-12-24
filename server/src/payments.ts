import {
	Asset,
	BASE_FEE,
	Horizon,
	Memo,
	Operation,
	TransactionBuilder,
	StrKey,
} from "@stellar/stellar-sdk"
import { isAssetCode, STABLE, type AssetCode } from "./assets.js"
import { chainAccountAt, logSigning, type ChainAccount } from "./chain-accounts.js"
import { custodian } from "./custody/index.js"
import { NETWORK_PASSPHRASE } from "./custody/local.js"
import { HORIZON, hasTrustline, lookupAccount, openTrustline } from "./stellar.js"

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
	/**
	 * What is being sent.
	 *
	 * XLM is the native asset and goes anywhere. USDC is the asset a loan
	 * against the balance is paid out in, which is the point of it: a person
	 * borrows against what they hold and sends the loan, instead of selling
	 * what they hold. It only reaches an address that has opened a trustline
	 * to it, which is Stellar's rule and not Rinde's.
	 */
	asset: AssetCode
	/**
	 * A text memo, when the destination needs one to know who paid.
	 *
	 * Rinde never asks a person for this. It exists because an exchange, or
	 * an offramp like MoonPay, hands out one shared address and tells the
	 * sender apart by the memo. A deposit sent without it is money that
	 * arrived and cannot be matched to anybody.
	 */
	memo?: string | null
}

export type PaymentProblem =
	| "destination"
	| "amount"
	| "self"
	| "memo"
	| "unfunded"
	| "submit"
	| "unsupported"
	| "trustline"

export const PAYMENT_MESSAGE: Record<PaymentProblem, string> = {
	destination: "That is not a Stellar address.",
	amount: "Enter an amount above zero.",
	self: "That is your own address.",
	memo: "That memo will not fit in a Stellar transaction.",
	unfunded: "Your Rinde address has no balance yet.",
	submit: "Stellar would not accept that payment.",
	unsupported: "That asset is not set up on this network yet.",
	trustline:
		"That address cannot accept this asset yet. It has to open a trustline to it first, or you can send XLM instead.",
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
		/* Always present, so a payment with no memo and a payment with an
		   empty one hash the same. A grant must not depend on which of the
		   two the caller happened to send. */
		memo: intent.memo?.trim() ?? "",
	}
}

/** Stellar holds a text memo in 28 bytes, not 28 characters. */
export const MEMO_MAX_BYTES = 28

export function checkPayment(intent: PaymentIntent, from: string): PaymentProblem | null {
	const details = paymentDetails(intent)
	if (!StrKey.isValidEd25519PublicKey(details.destination)) return "destination"
	if (details.destination === from) return "self"
	const amount = Number(details.amount)
	if (!Number.isFinite(amount) || amount <= 0) return "amount"
	if (Buffer.byteLength(details.memo, "utf8") > MEMO_MAX_BYTES) return "memo"
	if (!isAssetCode(details.asset)) return "unsupported"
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

	/* Resolved before anything is built, because a payment in an asset this
	   network has no issuer for is not a payment that can be fixed later. */
	let sending = Asset.native()
	if (details.asset !== "XLM") {
		const stable = STABLE[account.network]
		if (!stable || stable.code !== details.asset) {
			return { ok: false, problem: "unsupported", detail: PAYMENT_MESSAGE.unsupported }
		}
		sending = new Asset(stable.code, stable.issuer)
	}

	const theirs = await lookupAccount(details.destination, account.network)
	const createdAccount = !theirs.exists

	/* Only the native asset can open an account, and only an account that has
	   opened a trustline can hold anything else. Both are Stellar's rules, and
	   both are better said here than read out of a Horizon result code. */
	if (details.asset !== "XLM") {
		if (createdAccount) {
			return { ok: false, problem: "trustline", detail: PAYMENT_MESSAGE.trustline }
		}
		const stable = STABLE[account.network]!
		const ready = await hasTrustline(
			details.destination,
			stable.code,
			stable.issuer,
			account.network,
		)
		if (!ready) {
			/* Rinde holds the keys to its own accounts, so between two of its
			   own people there is nobody to ask: open the trustline for the
			   person being paid rather than refuse a payment they would have
			   accepted. It costs them a reserve, which is why it happens when
			   money is actually arriving and not at signup. Anyone else's
			   address is theirs to set up, and the refusal stands. */
			const theirRinde = await chainAccountAt(details.destination, account.network)
			if (!theirRinde) {
				return { ok: false, problem: "trustline", detail: PAYMENT_MESSAGE.trustline }
			}
			try {
				await openTrustline({
					publicKey: theirRinde.publicKey,
					keyRef: theirRinde.keyRef,
					code: stable.code,
					issuer: stable.issuer,
					network: account.network,
				})
			} catch {
				/* Most often their account is too new to carry another
				   reserve. Not something the sender can fix, and not a
				   failure to hide behind a generic submit error. */
				return { ok: false, problem: "trustline", detail: PAYMENT_MESSAGE.trustline }
			}
		}
	}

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
					asset: sending,
					amount: details.amount,
				}),
	)

	/* The memo rides on the transaction, not the operation, so it is set
	   once here whatever the operation above turned out to be. */
	if (details.memo) builder.addMemo(Memo.text(details.memo))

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
