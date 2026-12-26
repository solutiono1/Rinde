import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import { env } from "../env.js"
import { coverPayment } from "../fund/spend.js"
import { FundUnavailable } from "../fund/types.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"
import {
	CASH_OUT_STAGE,
	findCashOut,
	findForMoonpay,
	listCashOuts,
	moveCashOut,
	startCashOut,
	type CashOut,
} from "../offramp/jobs.js"
import {
	MOONPAY_TODO,
	MOONPAY_WIDGET,
	moonpayConfig,
	requireMoonpay,
	SELL_ASSET,
	sellLimits,
	sellUrl,
	verifyWebhook,
	WEBHOOK_TOLERANCE_SECONDS,
} from "../offramp/moonpay.js"
import { checkPayment, PAYMENT_MESSAGE, paymentDetails, sendPayment } from "../payments.js"

/**
 * Cashing out, through MoonPay.
 *
 * The shape of this is forced by how a sell actually works, which is worth
 * saying plainly because it is not the shape people expect. MoonPay does not
 * pull money. The person agrees a sale on MoonPay's side, MoonPay names a
 * deposit address and a memo, and then the sending app has to put the crypto
 * there itself, within 48 hours, or the sale fails. So Rinde signs a payment
 * at the end of this, which means the PIN gates it like every other payment.
 *
 * What the grant is bound to is the point. The browser does not get to name
 * the destination: it names a cash out, and the destination, the memo and
 * the amount all come off that row, which MoonPay filled in. A stolen grant
 * can complete one sale that the account already started, and nothing else.
 *
 * Nothing here is live money. The keys are sandbox keys and the asset is
 * testnet XLM. SECURITY.md section 6 says not to represent that as anything
 * else, so the read endpoint says which it is and the screen repeats it.
 */

function toRow(out: CashOut) {
	return {
		id: out.id,
		asset: out.asset,
		amount: out.amount,
		fiat: out.fiat,
		state: out.state,
		stage: CASH_OUT_STAGE[out.state],
		detail: out.detail,
		payoutAmount: out.payoutAmount,
		depositAddress: out.depositAddress,
		depositMemo: out.depositMemo,
		depositHash: out.depositHash,
		redeemHash: out.redeemHash,
		moonpayId: out.moonpayId,
		createdAt: out.createdAt,
		updatedAt: out.updatedAt,
		done: out.doneAt !== null,
	}
}

/**
 * MoonPay telling us what happened.
 *
 * Mounted outside `/v1`, on purpose. Everything under `/v1` is the browser's
 * API and is guarded by an origin check, which is right for a cookie and
 * wrong for a server that has no origin and no cookie. The signature is what
 * authenticates this, so it gets its own door rather than a hole cut in that
 * one.
 */
export function moonpayWebhookRoutes() {
	const app = new Hono<AppEnv>()

	/**
	 * The signature is checked against the raw body: re-serialising the
	 * JSON changes bytes and would fail every time. The timestamp is
	 * checked too, so somebody who once saw a valid request cannot replay
	 * a "paid out" forever.
	 */
	app.post("/", async (c) => {
		const config = moonpayConfig()
		const raw = await c.req.text()
		const verdict = verifyWebhook(
			c.req.header("moonpay-signature-v2"),
			raw,
			config?.webhookKey ?? null,
		)
		if (!verdict.ok) {
			/* 400, not 401: MoonPay retries on 5xx, and a request this
			   process will never accept should not be retried. */
			return c.json({ error: `Signature ${verdict.why}.` }, 400)
		}

		const body = z
			.object({
				type: z.string().optional(),
				data: z
					.object({
						id: z.string().optional(),
						externalTransactionId: z.string().nullish(),
						status: z.string().optional(),
						quoteCurrencyAmount: z.number().nullish(),
						failureReason: z.string().nullish(),
					})
					.optional(),
			})
			.safeParse(JSON.parse(raw) as unknown)
		if (!body.success) return c.json({ error: "Could not read that." }, 400)

		const data = body.data.data ?? {}
		const out = await findForMoonpay(data.id ?? null, data.externalTransactionId ?? null)
		if (!out) return c.json({ ok: true, matched: false })

		/* Only the two ends are acted on. Everything between them is
		   MoonPay's business and Rinde has nothing to do about it. */
		if (body.data.type === "sell_transaction_failed" || data.status === "failed") {
			/* Not from a final state. A sale that already paid out does not
			   become failed because a late webhook arrived out of order. */
			if (out.doneAt !== null) return c.json({ ok: true, matched: true })
			await moveCashOut(out.id, out.state, {
				to: "failed",
				detail: data.failureReason
					? `MoonPay stopped it: ${data.failureReason}`
					: "MoonPay stopped this sale.",
			})
			return c.json({ ok: true, matched: true })
		}

		if (data.status === "completed") {
			await moveCashOut(out.id, "sent", {
				to: "settled",
				detail: data.quoteCurrencyAmount
					? `${data.quoteCurrencyAmount} ${out.fiat} paid out.`
					: "Paid out.",
				payoutAmount: data.quoteCurrencyAmount?.toFixed(2) ?? null,
			})
			return c.json({ ok: true, matched: true })
		}

		return c.json({ ok: true, matched: true })
	})

	return app
}

export function offrampRoutes() {
	const app = new Hono<AppEnv>()

	app.use("*", requireSession)

	/* ------------------------------------------------------------- read */

	/** Whether cashing out works here, what it will take, and past sales. */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const config = moonpayConfig()
		const limits = await sellLimits()
		return c.json({
			configured: config !== null,
			mode: "sandbox",
			widget: MOONPAY_WIDGET.sandbox,
			asset: SELL_ASSET.label,
			limits,
			missing: MOONPAY_TODO,
			webhook: {
				/* Said out loud, because without it a sale never leaves
				   "On its way" even though MoonPay paid out. */
				configured: Boolean(config?.webhookKey),
				toleranceSeconds: WEBHOOK_TOLERANCE_SECONDS,
			},
			cashOuts: (await listCashOuts(session.accountId)).map(toRow),
		})
	})

	app.get("/:id", async (c) => {
		const session = c.get("session")!
		const out = await findCashOut(c.req.param("id"))
		if (!out || out.accountId !== session.accountId) {
			return c.json({ error: "No such cash out." }, 404)
		}
		return c.json({ cashOut: toRow(out) })
	})

	/* ------------------------------------------------------------ start */

	/**
	 * Opens a sale.
	 *
	 * No PIN. Nothing signs here and nothing moves: this writes a row and
	 * builds a signed URL. The PIN comes later, at the one step that spends.
	 */
	app.post("/start", async (c) => {
		const body = z
			.object({
				amount: z.string().min(1).max(30),
				fiat: z.string().min(3).max(5).default("usd"),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Say how much to cash out." }, 400)

		let config
		try {
			config = requireMoonpay()
		} catch (error) {
			return c.json({ error: (error as Error).message, configured: false }, 503)
		}

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const amount = Number(body.data.amount)
		if (!Number.isFinite(amount) || amount <= 0) {
			return c.json({ error: "Enter an amount above zero." }, 400)
		}

		/* MoonPay's own limits, asked rather than assumed, because the
		   minimum moves with the price. Checking here means the person is
		   told in Rinde's words instead of bouncing off MoonPay's screen. */
		const limits = await sellLimits()
		if (amount < limits.minimum) {
			return c.json(
				{
					error: `MoonPay will not sell less than ${limits.minimum} ${SELL_ASSET.label}.`,
					limits,
				},
				400,
			)
		}
		if (amount > limits.maximum) {
			return c.json(
				{
					error: `MoonPay will not sell more than ${limits.maximum} ${SELL_ASSET.label} at once.`,
					limits,
				},
				400,
			)
		}

		const out = await startCashOut({
			accountId: session.accountId,
			network: env.network,
			amount: amount.toFixed(7),
			fiat: body.data.fiat,
		})

		const url = sellUrl(
			{
				amount: amount.toFixed(7),
				/* Where MoonPay sends it back if the sale falls through. The
				   person's own Rinde address, so a refund lands where the
				   money came from. */
				refundAddress: account.publicKey,
				fiat: body.data.fiat,
				externalTransactionId: out.id,
				externalCustomerId: session.accountId,
				redirectUrl: `${env.appOrigin}/arrive?cashOut=${out.id}`,
			},
			config,
		)

		const quoted = await moveCashOut(out.id, "draft", {
			to: "quoted",
			detail: "Waiting on MoonPay.",
		})

		return c.json({ cashOut: toRow(quoted ?? out), url })
	})

	/* ---------------------------------------------------------- returned */

	/**
	 * What MoonPay put on the redirect.
	 *
	 * Their deposit address and tag arrive as query parameters on the way
	 * back, so the browser is the only thing that sees them first. It hands
	 * them here, they are written on the row, and from that point the
	 * browser's copy is not used again: the payment is built from the row.
	 */
	app.post("/:id/deposit-address", async (c) => {
		const body = z
			.object({
				moonpayId: z.string().min(1).max(120),
				depositAddress: z.string().min(1).max(120),
				depositMemo: z.string().max(40).nullish(),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "MoonPay did not say where to send it." }, 400)

		const session = c.get("session")!
		const out = await findCashOut(c.req.param("id"))
		if (!out || out.accountId !== session.accountId) {
			return c.json({ error: "No such cash out." }, 404)
		}
		if (out.state !== "quoted") {
			return c.json({ cashOut: toRow(out), already: true })
		}

		const moved = await moveCashOut(out.id, "quoted", {
			to: "awaiting_deposit",
			detail: "MoonPay is waiting for the XLM.",
			moonpayId: body.data.moonpayId,
			depositAddress: body.data.depositAddress,
			depositMemo: body.data.depositMemo ?? null,
		})
		return c.json({ cashOut: toRow(moved ?? out) })
	})

	/* ----------------------------------------------------------- deposit */

	/**
	 * Sends MoonPay the XLM, under the PIN.
	 *
	 * Every value the payment uses is read off the row here, so the browser
	 * cannot name a destination and a grant cannot be pointed somewhere
	 * else. That is the same rule `/v1/custody/pay` follows.
	 *
	 * The grant is hashed against the address and the amount as well as the
	 * id, because the id alone binds the approval to a row rather than to a
	 * payment. The address on that row arrives in a webhook from MoonPay,
	 * and a webhook that landed between the PIN and this call would move
	 * the money somewhere the person never saw. Now that changes the hash
	 * and the grant is refused, which is the right answer: ask again, with
	 * the new address on the screen.
	 */
	app.post("/:id/deposit", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Confirm with your PIN." }, 400)

		const session = c.get("session")!
		const out = await findCashOut(c.req.param("id"))
		if (!out || out.accountId !== session.accountId) {
			return c.json({ error: "No such cash out." }, 404)
		}
		if (out.state === "sent" || out.state === "settled") {
			return c.json({ cashOut: toRow(out), already: true })
		}
		if (out.state === "failed") {
			return c.json({ error: `That sale stopped. ${out.detail}` }, 409)
		}
		if (out.state !== "awaiting_deposit" || !out.depositAddress) {
			return c.json({ error: "MoonPay has not said where to send it yet." }, 409)
		}

		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const intent = {
			destination: out.depositAddress,
			amount: out.amount,
			asset: "XLM" as const,
			memo: out.depositMemo,
		}
		const problem = checkPayment(intent, account.publicKey)
		if (problem) return c.json({ error: PAYMENT_MESSAGE[problem] }, 400)

		/* Spent before anything is built, so a replay of this request fails
		   here rather than paying MoonPay twice. */
		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"moonpay.deposit",
			actionHash("moonpay.deposit", {
				cashOut: out.id,
				destination: out.depositAddress,
				amount: out.amount,
				memo: out.depositMemo ?? null,
			}),
		)
		if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

		/* Most of the balance is earning, so redeem exactly the shortfall
		   under this same grant. Cashing out should not need the person to
		   take money out of the fund first. */
		let covered
		try {
			covered = await coverPayment(account, paymentDetails(intent).amount, meta(c))
		} catch (error) {
			if (error instanceof FundUnavailable) {
				return c.json({ error: "The venue could not be reached. Nothing moved." }, 503)
			}
			throw error
		}
		if (!covered.ok) {
			return c.json({ error: "That is more than you have.", short: covered.short }, 400)
		}

		/* The state moves before the money does. If this process dies
		   mid-submit, the row says `sent` and nobody retries it blind, which
		   is the right way round for a leg that cannot be undone. */
		const claimed = await moveCashOut(out.id, "awaiting_deposit", {
			to: "sent",
			detail: "Sending it to MoonPay.",
			redeemHash: covered.redeemed ? covered.hash : null,
		})
		if (!claimed) return c.json({ error: "That cash out just moved. Reload it." }, 409)

		const result = await sendPayment(account, intent, {
			action: "moonpay.deposit",
			...meta(c),
		})
		if (!result.ok && result.problem === "unconfirmed") {
			/* It may have gone. The row stays `sent`, which nothing retries. */
			await moveCashOut(claimed.id, "sent", {
				to: "sent",
				detail: "Sent, but Stellar has not confirmed it yet.",
				depositHash: result.hash,
			})
			return c.json({ error: PAYMENT_MESSAGE.unconfirmed, hash: result.hash }, 504)
		}
		if (!result.ok) {
			/* Say where the money is. A redemption may already have run to
			   cover this, so the balance moved even though the sale did not,
			   and "Stellar would not accept it" on its own reads like money
			   that went missing. It did not: it is in cash, and the next
			   sweep puts it back to work. */
			const where = covered.redeemed
				? ` The ${covered.redeemed} XLM taken out of the fund for it is in your balance.`
				: " Nothing left your balance."
			await moveCashOut(claimed.id, "sent", {
				to: "failed",
				detail: `Stellar would not accept the deposit.${where}`,
			})
			return c.json({ error: PAYMENT_MESSAGE[result.problem], detail: result.detail }, 400)
		}

		const sent = await moveCashOut(claimed.id, "sent", {
			to: "sent",
			detail: "Sent to MoonPay. They pay out from here.",
			depositHash: result.hash,
		})

		return c.json({
			cashOut: toRow(sent ?? claimed),
			hash: result.hash,
			redeemed: covered.redeemed,
			redeemHash: covered.hash,
		})
	})

	return app
}
