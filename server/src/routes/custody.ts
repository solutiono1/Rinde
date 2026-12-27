import { Hono } from "hono"
import { z } from "zod"
import {
	ensureFunded,
	findChainAccount,
	logSigning,
	provisionChainAccount,
	recentSigningLog,
} from "../chain-accounts.js"
import { custodian } from "../custody/index.js"
import { env } from "../env.js"
import { ASSET_CODES } from "../assets.js"
import { coverPayment, unwindBorrow, type Cover } from "../fund/spend.js"
import {
	actionHash,
	consumeGrant,
	createGrant,
	isAction,
	GRANT_MESSAGE,
	GRANT_LIFETIME_MINUTES,
	type Action,
} from "../grants.js"
import { take } from "../lib/rate-limit.js"
import { FaucetCoolingDown, topUpOnTestnet } from "../stellar.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"
import {
	MAX_PIN_LENGTH,
	MIN_PIN_LENGTH,
	PIN_MESSAGE,
	PinAlreadySet,
	changePin,
	checkPin,
	hasPin,
	setPin,
	verifyPin,
	type PinVerdict,
} from "../pins.js"
import {
	PAYMENT_MESSAGE,
	checkPayment,
	paymentDetails,
	readyPayment,
	sendPayment,
} from "../payments.js"
import { recentPayments } from "../activity.js"
import { lookupAccount } from "../stellar.js"
import { refusal as fundRefusal } from "./fund.js"

/**
 * Custody: the address, the PIN, and the grant that stands between them.
 *
 * The shape here follows SECURITY.md section 2.3. Signing in gets you these
 * endpoints. Only a PIN gets you a grant, and only a grant gets a signature.
 * The grant comes back in the response body, never in a cookie, because a
 * cookie would ride along on every request and a stolen one would then carry
 * the second factor with it. Holding it in memory for five minutes is the
 * point.
 */

const PIN_FIELD = z.string().trim().min(1).max(32)

/** How often somebody may try a PIN, on top of the per-account lockout. */
const PIN_PER_IP = { limit: 30, windowSeconds: 900 }

function pinRefusal(verdict: Exclude<PinVerdict, { ok: true }>) {
	if (verdict.reason === "not-set") {
		return { body: { error: "Set a PIN first." }, status: 409 as const }
	}
	if (verdict.reason === "locked") {
		return {
			body: {
				error: "Too many wrong tries. Try again shortly.",
				lockedUntil: verdict.until.toISOString(),
			},
			status: 423 as const,
		}
	}
	return {
		body: { error: "That PIN is not right.", triesLeft: verdict.triesLeft },
		status: 401 as const,
	}
}

export function custodyRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	/**
	 * The account's Stellar address.
	 *
	 * Made on first ask and never again, then funded if this is testnet. The
	 * reply says who holds the key, which network it is on and whether the
	 * address exists on chain yet, because all three change what you can do
	 * with it and none of them should have to be guessed.
	 */
	app.get("/account", async (c) => {
		const session = c.get("session")!
		const account = await provisionChainAccount(
			session.accountId,
			"stellar",
			env.network,
		)
		const funded = await ensureFunded(account)

		/* Horizon is somebody else's service. If it is down we still know the
		   address, and saying "we cannot read the chain right now" beats
		   reporting a zero balance that is not true. */
		const onChain = await lookupAccount(account.publicKey, account.network).catch(
			() => null,
		)

		return c.json({
			publicKey: account.publicKey,
			network: account.network,
			custodian: account.custodian,
			custodyNote: custodian().describe(),
			funded,
			chainReadable: onChain !== null,
			exists: onChain?.exists ?? null,
			balances: onChain?.balances ?? [],
		})
	})

	/* Friendbot pours about 10,000 XLM and will do it more than once, but not
	   twice in quick succession. Six an hour is well past anything a person
	   testing the app needs and keeps one account from leaning on a service
	   everybody else on testnet shares. */
	const TOP_UPS = { limit: 6, windowSeconds: 3600 }

	/**
	 * More testnet XLM, on request.
	 *
	 * The first fill happens by itself when the address is made. This is for
	 * afterwards, when somebody has spent what they had and would otherwise
	 * have to leave Rinde, find the Stellar laboratory and paste an address
	 * into it to carry on looking around.
	 *
	 * No PIN. A PIN guards money leaving; nothing leaves here.
	 */
	app.post("/top-up", async (c) => {
		const session = c.get("session")!

		if (env.network !== "testnet") {
			return c.json(
				{ error: "There is no faucet on mainnet. Real money has to come from somebody." },
				409,
			)
		}

		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const allowed = await take(`top-up:${session.accountId}`, TOP_UPS.limit, TOP_UPS.windowSeconds)
		if (!allowed.ok) {
			return c.json(
				{ error: "That is a lot of testnet money. Try again in a little while." },
				429,
				{ "retry-after": String(allowed.retryAfterSeconds) },
			)
		}

		let hash: string
		try {
			hash = await topUpOnTestnet(account.publicKey)
		} catch (error) {
			if (error instanceof FaucetCoolingDown) return c.json({ error: error.message }, 429)
			return c.json({ error: "The faucet could not be reached. Nothing arrived." }, 503)
		}

		/* Read the balance back rather than report the pour as a number we
		   did not measure. Horizon being slow is not a failure of the pour,
		   so a read that fails still returns the hash. */
		const onChain = await lookupAccount(account.publicKey, account.network).catch(() => null)

		return c.json({
			hash,
			balances: onChain?.balances ?? [],
			chainReadable: onChain !== null,
		})
	})

	/** Whether this account has a PIN yet. The onboarding screen asks this. */
	app.get("/pin", async (c) => {
		const session = c.get("session")!
		return c.json({
			set: await hasPin(session.accountId),
			minLength: MIN_PIN_LENGTH,
			maxLength: MAX_PIN_LENGTH,
		})
	})

	/** Sets it, once. There is no path here that overwrites one without the old one. */
	app.post("/pin", async (c) => {
		const body = z
			.object({ pin: PIN_FIELD })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Choose a PIN." }, 400)

		const problem = checkPin(body.data.pin)
		if (problem) return c.json({ error: PIN_MESSAGE[problem] }, 400)

		const session = c.get("session")!
		try {
			await setPin(session.accountId, body.data.pin)
		} catch (error) {
			if (error instanceof PinAlreadySet) return c.json({ error: error.message }, 409)
			throw error
		}
		return c.json({ set: true }, 201)
	})

	/** Changing it needs the old one, and a wrong old one counts towards the lockout. */
	app.put("/pin", async (c) => {
		const body = z
			.object({ current: PIN_FIELD, next: PIN_FIELD })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give the old PIN and the new one." }, 400)

		const problem = checkPin(body.data.next)
		if (problem) return c.json({ error: PIN_MESSAGE[problem] }, 400)

		const session = c.get("session")!
		const verdict = await changePin(session.accountId, body.data.current, body.data.next)
		if (!verdict.ok) {
			const refusal = pinRefusal(verdict)
			return c.json(refusal.body, refusal.status)
		}
		return c.json({ set: true })
	})

	/**
	 * The gate.
	 *
	 * Takes the PIN and the exact action it is for, and hands back a grant that
	 * fits nothing else. `details` is hashed here, from the same values the
	 * signing path will hash, so the grant cannot be re-aimed at a different
	 * payment afterwards.
	 */
	app.post("/pin/verify", async (c) => {
		const body = z
			.object({
				pin: PIN_FIELD,
				action: z.string().min(1).max(64),
				details: z.record(z.string(), z.unknown()).default({}),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Confirm with your PIN." }, 400)

		if (!isAction(body.data.action)) {
			return c.json({ error: "Rinde cannot sign that." }, 400)
		}
		const action: Action = body.data.action

		const session = c.get("session")!
		const limited = await take(
			`pin:${session.accountId}`,
			PIN_PER_IP.limit,
			PIN_PER_IP.windowSeconds,
		)
		if (!limited.ok) {
			return c.json(
				{ error: "Too many tries. Wait a moment.", retryAfter: limited.retryAfterSeconds },
				429,
			)
		}

		const verdict = await verifyPin(session.accountId, body.data.pin)
		if (!verdict.ok) {
			const refusal = pinRefusal(verdict)
			return c.json(refusal.body, refusal.status)
		}

		const hash = actionHash(action, body.data.details)
		const grant = await createGrant(session.accountId, action, hash)
		return c.json({
			grant: grant.token,
			action,
			expiresAt: grant.expiresAt.toISOString(),
			validForMinutes: GRANT_LIFETIME_MINUTES,
		})
	})

	/**
	 * A payment, which is the first thing that actually signs.
	 *
	 * Note what is not in the request: a transaction. The server builds it from
	 * the destination and the amount, and those same two values are what the
	 * grant was hashed against, so a grant cannot be pointed at a different
	 * payment than the one its PIN confirmed. Without a matching grant nothing
	 * is built at all, which is the sentence SECURITY.md section 2.3 asks for:
	 * a stolen cookie cannot spend.
	 */
	app.post("/pay", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				destination: z.string().min(1).max(120),
				amount: z.string().min(1).max(30),
				/* Defaults to the native asset, so every caller written before
				   loans existed keeps sending exactly what it sent before. */
				asset: z.enum(ASSET_CODES).default("XLM"),
				/* What an exchange needs to know whose deposit it is. Hashed
				   into the grant with the rest. */
				memo: z.string().max(28).optional(),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Give an address and an amount." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		const intent = {
			destination: body.data.destination,
			amount: body.data.amount,
			asset: body.data.asset,
			memo: body.data.memo,
		}
		const problem = checkPayment(intent, account.publicKey)
		if (problem) return c.json({ error: PAYMENT_MESSAGE[problem] }, 400)

		/* The grant is spent before anything is built. A replay of the same
		   request therefore fails here rather than sending twice. */
		const spent = await consumeGrant(
			body.data.grant,
			session.accountId,
			"stellar.payment",
			actionHash("stellar.payment", paymentDetails(intent)),
		)
		if (!spent.ok) {
			await logSigning({
				accountId: session.accountId,
				chain: "stellar",
				network: env.network,
				action: "stellar.payment",
				custodian: account.custodian,
				outcome: "refused",
				detail: `grant ${spent.reason}`,
				...meta(c),
			})
			return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)
		}

		/* Can it arrive at all? Asked before a penny is redeemed or borrowed,
		   because the other order leaves a loan behind for a payment the other
		   side was never able to receive. */
		const ready = await readyPayment(account, intent)
		if (!ready.ok) return c.json({ error: ready.detail }, 400)

		/* Most of the balance is earning, so the cash on hand is usually less
		   than the balance on screen. Redeem exactly the shortfall, under this
		   payment's own grant, and leave the rest earning. Nobody is asked to
		   move money out of the fund first; that would be the invest button
		   backwards. */
		let covered: Cover
		try {
			covered = await coverPayment(
				account,
				paymentDetails(intent).amount,
				meta(c),
				paymentDetails(intent).asset,
			)
		} catch (error) {
			const said = fundRefusal(error)
			if (said) return c.json(said, 400)
			throw error
		}
		if (!covered.ok) {
			await logSigning({
				accountId: session.accountId,
				chain: "stellar",
				network: env.network,
				action: "stellar.payment",
				custodian: account.custodian,
				outcome: "refused",
				detail: `short ${covered.short}, earning ${covered.earning}`,
				...meta(c),
			})
			return c.json({ error: "That is more than you have.", short: covered.short }, 400)
		}

		let result: Awaited<ReturnType<typeof sendPayment>>
		try {
			result = await sendPayment(account, intent, {
				action: "stellar.payment",
				...meta(c),
			})
		} catch (error) {
			/* Thrown before anything was submitted: the submit itself never
			   throws out of there. So nothing went, and a loan drawn for it
			   goes back. */
			console.error("A payment could not be built or signed", error)
			result = { ok: false, problem: "submit", detail: String(error) }
		}
		if (!result.ok && result.problem === "unconfirmed") {
			return c.json(
				{ error: PAYMENT_MESSAGE.unconfirmed, hash: result.hash, borrowed: covered.borrowed ?? null },
				504,
			)
		}
		if (!result.ok) {
			const owed = await unwindBorrow(account, covered, meta(c))
			const where = owed
				? ` You still owe the ${owed} USDC borrowed for it. It is in your balance, and you can pay it back on Earn.`
				: covered.borrowed
					? " The loan drawn for it has been paid back."
					: ""
			return c.json(
				{ error: `${PAYMENT_MESSAGE[result.problem]}${where}`, detail: result.detail, owed },
				400,
			)
		}
		return c.json({
			hash: result.hash,
			createdAccount: result.createdAccount,
			/* Said out loud, because the person should know their earning
			   balance went down by exactly this and not by more. */
			redeemed: covered.redeemed,
			/* And when it did not go down at all, that is the more important
			   thing to say: the position is still there and this was a loan
			   against it, not a sale of it. Reporting a borrow as a
			   redemption would be the one lie the product cannot tell. */
			borrowed: covered.borrowed ?? null,
			fundHash: covered.hash,
			redeemHash: covered.redeemed ? covered.hash : null,
		})
	})

	/**
	 * What has come in and gone out, read off the ledger.
	 *
	 * Not a list the browser keeps. It survives a reload, it includes money
	 * other people sent, and every row carries a transaction anybody can check.
	 */
	app.get("/activity", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ ready: false, entries: [] })
		try {
			return c.json({ ready: true, entries: await recentPayments(account) })
		} catch (error) {
			console.error("Could not read the activity", error)
			return c.json({ ready: false, entries: [], error: "Stellar is not answering just now." })
		}
	})

	/** What has signed, or tried to. Settings shows this. */
	app.get("/log", async (c) => {
		const session = c.get("session")!
		const entries = await recentSigningLog(session.accountId)
		return c.json({
			entries: entries.map((entry) => ({
				id: entry.id,
				action: entry.action,
				outcome: entry.outcome,
				detail: entry.detail,
				at: entry.createdAt.toISOString(),
			})),
		})
	})

	/** The address, without making one. Used by tests and by /debug. */
	app.get("/account/peek", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		return c.json({ publicKey: account?.publicKey ?? null, network: env.network })
	})

	return app
}
