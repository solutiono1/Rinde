import { one, sql } from "../db.js"
import type { Network } from "../custody/types.js"
import { newId } from "../lib/ids.js"

/**
 * Cash outs, and the states one moves through.
 *
 * The shape is deliberately the same as `arrivals/jobs.ts`, because the
 * problem is the same one in the other direction: a move across two systems
 * where a leg can half happen. A move only runs from the state the caller
 * believed it was in, so two workers cannot both advance one sale, and the
 * loser is told it moved rather than writing over the winner.
 *
 * The one extra rule here is that money leaves. `sent` is the state after
 * Rinde has signed and submitted a payment to MoonPay, and nothing walks
 * back out of it. A cash out that reaches `sent` and then fails is a
 * support problem, not a retry, which is why the attempt that sends checks
 * the state first and the state change happens before the person sees
 * anything that suggests it is safe to press again.
 */

export const CASH_OUT_STATES = [
	/** Row made, nothing told to MoonPay yet. */
	"draft",
	/** The widget was opened. Waiting for the person to finish on their side. */
	"quoted",
	/** MoonPay named a deposit address and a memo. Rinde owes them the XLM. */
	"awaiting_deposit",
	/** Rinde signed and submitted the deposit. */
	"sent",
	/** MoonPay says the payout happened. */
	"settled",
	/** Stopped, and `detail` says why in a sentence. */
	"failed",
] as const

export type CashOutState = (typeof CASH_OUT_STATES)[number]

/** What a person is shown. Six internal states would be noise to them. */
export const CASH_OUT_STAGE: Record<CashOutState, string> = {
	draft: "Starting",
	quoted: "With MoonPay",
	awaiting_deposit: "Ready to send",
	sent: "On its way",
	settled: "Paid out",
	failed: "Stopped",
}

export type CashOut = {
	id: string
	accountId: string
	network: Network
	asset: string
	amount: string
	fiat: string
	moonpayId: string | null
	depositAddress: string | null
	depositMemo: string | null
	payoutAmount: string | null
	state: CashOutState
	detail: string
	attempts: number
	depositHash: string | null
	redeemHash: string | null
	createdAt: Date
	updatedAt: Date
	doneAt: Date | null
}

type Row = {
	id: string
	account_id: string
	network: string
	asset: string
	amount: string
	fiat: string
	moonpay_id: string | null
	deposit_address: string | null
	deposit_memo: string | null
	payout_amount: string | null
	state: string
	detail: string
	attempts: number
	deposit_hash: string | null
	redeem_hash: string | null
	created_at: Date
	updated_at: Date
	done_at: Date | null
}

const COLUMNS = `id, account_id, network, asset, amount, fiat, moonpay_id,
	deposit_address, deposit_memo, payout_amount, state, detail, attempts,
	deposit_hash, redeem_hash, created_at, updated_at, done_at`

function toCashOut(row: Row): CashOut {
	return {
		id: row.id,
		accountId: row.account_id,
		network: row.network as Network,
		asset: row.asset,
		amount: row.amount,
		fiat: row.fiat,
		moonpayId: row.moonpay_id,
		depositAddress: row.deposit_address,
		depositMemo: row.deposit_memo,
		payoutAmount: row.payout_amount,
		state: row.state as CashOutState,
		detail: row.detail,
		attempts: row.attempts,
		depositHash: row.deposit_hash,
		redeemHash: row.redeem_hash,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		doneAt: row.done_at,
	}
}

const FINAL: CashOutState[] = ["settled", "failed"]

export async function startCashOut(input: {
	accountId: string
	network: Network
	amount: string
	fiat: string
}): Promise<CashOut> {
	const row = await one<Row>(
		`insert into cash_outs (id, account_id, network, amount, fiat, state, detail)
		 values ($1, $2, $3, $4, $5, 'draft', $6)
		 returning ${COLUMNS}`,
		[
			newId("out"),
			input.accountId,
			input.network,
			input.amount,
			input.fiat.toUpperCase(),
			"Opening MoonPay.",
		],
	)
	if (!row) throw new Error("A cash out was written and then was not there.")
	return toCashOut(row)
}

export type CashOutMove = {
	to: CashOutState
	detail: string
	moonpayId?: string | null
	depositAddress?: string | null
	depositMemo?: string | null
	payoutAmount?: string | null
	depositHash?: string | null
	redeemHash?: string | null
}

/**
 * Advances a cash out, but only from where the caller left it.
 *
 * Null means somebody else moved it first. For a cash out that matters more
 * than it does for an arrival: the move out of `awaiting_deposit` is what
 * guards the payment, so two requests racing cannot both send.
 */
export async function moveCashOut(
	id: string,
	from: CashOutState,
	move: CashOutMove,
): Promise<CashOut | null> {
	const row = await one<Row>(
		`update cash_outs set
		 	state = $3,
		 	detail = $4,
		 	attempts = attempts + 1,
		 	moonpay_id = coalesce($5, moonpay_id),
		 	deposit_address = coalesce($6, deposit_address),
		 	deposit_memo = coalesce($7, deposit_memo),
		 	payout_amount = coalesce($8, payout_amount),
		 	deposit_hash = coalesce($9, deposit_hash),
		 	redeem_hash = coalesce($10, redeem_hash),
		 	updated_at = now(),
		 	done_at = case when $3 = any($11::text[]) then now() else done_at end
		 where id = $1 and state = $2
		 returning ${COLUMNS}`,
		[
			id,
			from,
			move.to,
			move.detail,
			move.moonpayId ?? null,
			move.depositAddress ?? null,
			move.depositMemo ?? null,
			move.payoutAmount ?? null,
			move.depositHash ?? null,
			move.redeemHash ?? null,
			FINAL,
		],
	)
	return row ? toCashOut(row) : null
}

export async function findCashOut(id: string): Promise<CashOut | null> {
	const row = await one<Row>(`select ${COLUMNS} from cash_outs where id = $1`, [id])
	return row ? toCashOut(row) : null
}

/**
 * Finds the cash out a webhook is about.
 *
 * MoonPay sends their own transaction id, and `externalTransactionId`, which
 * is Rinde's. Either one identifies the row, and taking both means a webhook
 * that arrives before the redirect still lands somewhere.
 */
export async function findForMoonpay(
	moonpayId: string | null,
	externalId: string | null,
): Promise<CashOut | null> {
	if (moonpayId) {
		const row = await one<Row>(`select ${COLUMNS} from cash_outs where moonpay_id = $1`, [
			moonpayId,
		])
		if (row) return toCashOut(row)
	}
	if (externalId) {
		const row = await one<Row>(`select ${COLUMNS} from cash_outs where id = $1`, [externalId])
		if (row) return toCashOut(row)
	}
	return null
}

export async function listCashOuts(accountId: string, limit = 25): Promise<CashOut[]> {
	const rows = await sql<Row>(
		`select ${COLUMNS} from cash_outs
		 where account_id = $1
		 order by created_at desc
		 limit $2`,
		[accountId, Math.min(Math.max(limit, 1), 100)],
	)
	return rows.map(toCashOut)
}
