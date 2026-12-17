import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * MoonPay, the fiat offramp.
 *
 * Every fact in this file was read off MoonPay's own API or its docs on
 * 2026-12-17, not remembered. The two that shape the design:
 *
 * `GET https://api.moonpay.com/v3/currencies` lists `xlm` with
 * `isSellSupported: true` and `supportsTestMode: true`, so Stellar's native
 * asset can be sold against sandbox credentials. It lists `usdc_xlm` with
 * `isSellSupported: true` but `supportsTestMode: false`, so USDC on Stellar
 * cannot. That is why this build sells XLM and says so rather than quietly
 * selling something else.
 *
 * `xlm` also has `supportsAddressTag: true`. MoonPay hands out one deposit
 * address and tells senders apart by the tag, which on Stellar is a text
 * memo. A deposit sent without it is money that arrived and cannot be
 * matched to anybody, so the memo is carried through the grant and into the
 * transaction rather than treated as optional.
 *
 * Nothing here holds a live key. Everything is read from the environment,
 * and when it is not set the routes say so instead of pretending.
 */

/** Where the sell widget lives. Sandbox is the only one this build uses. */
export const MOONPAY_WIDGET = {
	sandbox: "https://sell-sandbox.moonpay.com",
	/* MoonPay's docs do not publish a production sell host, and this build
	   has no business guessing one. Live credentials are gated by their
	   compliance review anyway. SECURITY.md section 6. */
	live: null as string | null,
}

export const MOONPAY_API = "https://api.moonpay.com"

/**
 * The asset sold, and why there is no choice about it.
 *
 * Checked against the live currency list, not assumed.
 */
export const SELL_ASSET = {
	code: "xlm",
	label: "XLM",
	/* From the currency record on 2026-12-17. Refreshed at runtime by
	   `sellLimits`, because MoonPay moves it with the price. */
	fallbackMinimum: 168.45113,
	fallbackMaximum: 100000,
}

/** What is still missing before this is a live offramp and not a sandbox one. */
export const MOONPAY_TODO = [
	"Live credentials, which are gated by MoonPay's own compliance review.",
	"A production sell host, which MoonPay's docs do not publish.",
	"Payout method selection. The widget defaults, and Rinde does not steer it.",
	"KYC state. MoonPay holds it; Rinde never sees a document and should not.",
	"USDC on Stellar, which MoonPay sells live but not in test mode.",
]

export type MoonpayConfig = {
	publishableKey: string
	secretKey: string
	webhookKey: string | null
}

export class MoonpayUnconfigured extends Error {}

/**
 * The keys, or a clear no.
 *
 * Three different keys, which is easy to get wrong. The publishable key goes
 * in the URL. The secret key signs the URL and never leaves this process.
 * The webhook key verifies what MoonPay sends back and is a third key again,
 * from a different page of their dashboard.
 */
export function moonpayConfig(): MoonpayConfig | null {
	const publishableKey = process.env.MOONPAY_PUBLISHABLE_KEY?.trim()
	const secretKey = process.env.MOONPAY_SECRET_KEY?.trim()
	if (!publishableKey || !secretKey) return null
	return {
		publishableKey,
		secretKey,
		webhookKey: process.env.MOONPAY_WEBHOOK_KEY?.trim() || null,
	}
}

export function requireMoonpay(): MoonpayConfig {
	const config = moonpayConfig()
	if (!config) {
		throw new MoonpayUnconfigured(
			"Cashing out is not switched on here. It needs MoonPay sandbox keys.",
		)
	}
	return config
}

/**
 * Signs a widget URL the way MoonPay checks it.
 *
 * HMAC-SHA256 over the query string *including* the leading question mark,
 * base64, then URL encoded when appended. The question mark is the part
 * everybody gets wrong, so there is a test with MoonPay's own published
 * vector pinning it: signing without it produces a different, wrong value
 * that their docs name explicitly.
 *
 * The signature goes last. MoonPay requires that when a wallet address is in
 * the URL, which for a sell it always is.
 */
export function signUrl(url: string, secretKey: string): string {
	const search = new URL(url).search
	const signature = createHmac("sha256", secretKey).update(search).digest("base64")
	return `${url}&signature=${encodeURIComponent(signature)}`
}

export type SellRequest = {
	/** How much XLM is being sold. Already checked against the limits. */
	amount: string
	/** Where MoonPay sends the XLM back if the sale falls through. */
	refundAddress: string
	/** What the person gets paid in. */
	fiat: string
	/** Rinde's own id for this cash out, so the two sides can be matched. */
	externalTransactionId: string
	externalCustomerId: string
	email?: string | null
	/** Where MoonPay returns the person, with the deposit address on it. */
	redirectUrl: string
	theme?: "light" | "dark"
}

/**
 * The signed sell URL.
 *
 * Parameter names are MoonPay's, read off their off-ramp parameters page:
 * `baseCurrencyCode` is what is being sold, `baseCurrencyAmount` how much,
 * `quoteCurrencyCode` what it is paid out in, and `refundWalletAddress` is
 * where it goes back to if the sale fails. It is a refund address, not the
 * deposit address: MoonPay gives that one out afterwards.
 */
export function sellUrl(request: SellRequest, config: MoonpayConfig): string {
	const base = MOONPAY_WIDGET.sandbox
	const query = new URLSearchParams({
		apiKey: config.publishableKey,
		baseCurrencyCode: SELL_ASSET.code,
		baseCurrencyAmount: request.amount,
		quoteCurrencyCode: request.fiat.toLowerCase(),
		refundWalletAddress: request.refundAddress,
		redirectURL: request.redirectUrl,
		externalTransactionId: request.externalTransactionId,
		externalCustomerId: request.externalCustomerId,
		theme: request.theme ?? "light",
	})
	if (request.email) query.set("email", request.email)

	return signUrl(`${base}/?${query.toString()}`, config.secretKey)
}

/* ------------------------------------------------------------- webhooks */

/** How far out of date a webhook's timestamp may be before it is a replay. */
export const WEBHOOK_TOLERANCE_SECONDS = 300

export type WebhookVerdict =
	| { ok: true }
	| { ok: false; why: "missing" | "malformed" | "stale" | "mismatch" | "unconfigured" }

/**
 * Checks that MoonPay sent this, and sent it recently.
 *
 * The header is `t=<unix seconds>,s=<hex>`, and the signed string is the
 * timestamp, a dot, and the raw body. Raw, not reparsed: re-serialising JSON
 * changes bytes and would fail every time.
 *
 * The timestamp is checked as well as the signature. A signature alone is
 * replayable forever by anybody who once saw a valid request, and a webhook
 * that marks a cash out settled is worth replaying.
 */
export function verifyWebhook(
	header: string | null | undefined,
	rawBody: string,
	webhookKey: string | null,
	now = Date.now(),
): WebhookVerdict {
	if (!webhookKey) return { ok: false, why: "unconfigured" }
	if (!header) return { ok: false, why: "missing" }

	const parts = new Map<string, string>()
	for (const piece of header.split(",")) {
		const at = piece.indexOf("=")
		if (at > 0) parts.set(piece.slice(0, at).trim(), piece.slice(at + 1).trim())
	}

	const timestamp = parts.get("t")
	const signature = parts.get("s")
	if (!timestamp || !signature) return { ok: false, why: "malformed" }

	const seconds = Number(timestamp)
	if (!Number.isFinite(seconds)) return { ok: false, why: "malformed" }
	if (Math.abs(now / 1000 - seconds) > WEBHOOK_TOLERANCE_SECONDS) {
		return { ok: false, why: "stale" }
	}

	const expected = createHmac("sha256", webhookKey)
		.update(`${timestamp}.${rawBody}`)
		.digest("hex")

	const a = Buffer.from(expected, "utf8")
	const b = Buffer.from(signature, "utf8")
	/* Lengths differing is itself a mismatch, and timingSafeEqual throws on
	   it rather than returning false. */
	if (a.length !== b.length) return { ok: false, why: "mismatch" }
	return timingSafeEqual(a, b) ? { ok: true } : { ok: false, why: "mismatch" }
}

/* ------------------------------------------------------------- currency */

export type SellLimits = {
	minimum: number
	maximum: number
	/** False when the live list could not be read and the fallback is in use. */
	live: boolean
}

let cached: { at: number; limits: SellLimits } | null = null
const CACHE_MS = 10 * 60 * 1000

/**
 * What MoonPay will actually accept, asked rather than assumed.
 *
 * The minimum moves with the price, so a number written into this file goes
 * wrong quietly. The currency list is public and needs no key, so this reads
 * it, caches it for ten minutes, and falls back to the last value seen on
 * 2026-12-17 if the call fails. The fallback is marked as such, because a
 * limit that might be stale should not be shown as if it were checked.
 */
export async function sellLimits(now = Date.now()): Promise<SellLimits> {
	if (cached && now - cached.at < CACHE_MS) return cached.limits

	try {
		const response = await fetch(`${MOONPAY_API}/v3/currencies`, {
			signal: AbortSignal.timeout(8000),
		})
		if (!response.ok) throw new Error(String(response.status))
		const rows = (await response.json()) as {
			code?: string
			minSellAmount?: number | null
			maxSellAmount?: number | null
			isSellSupported?: boolean
			supportsTestMode?: boolean
		}[]
		const row = rows.find((entry) => entry.code === SELL_ASSET.code)
		if (!row?.isSellSupported || !row.minSellAmount || !row.maxSellAmount) {
			throw new Error("xlm is not sellable right now")
		}
		const limits: SellLimits = {
			minimum: row.minSellAmount,
			maximum: row.maxSellAmount,
			live: true,
		}
		cached = { at: now, limits }
		return limits
	} catch {
		return {
			minimum: SELL_ASSET.fallbackMinimum,
			maximum: SELL_ASSET.fallbackMaximum,
			live: false,
		}
	}
}

/** For tests, and for a process that wants a fresh read. */
export function resetSellLimits() {
	cached = null
}
