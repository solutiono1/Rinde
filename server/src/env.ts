import { setting } from "./lib/setting.js"

/**
 * Configuration, read once and checked once.
 *
 * A missing DATABASE_URL should stop the process at boot with a sentence a
 * person can act on, not fail later inside a request with a stack trace.
 *
 * Google and the email provider are optional on purpose. The code for both is
 * here and finished; what is missing is credentials, and the honest behaviour
 * without them is to say so at the endpoint rather than pretend.
 */

/** The host part of an origin, or null when there is not one. */
function hostOf(origin: string | undefined): string | null {
	if (!origin) return null
	try {
		return new URL(origin).hostname
	} catch {
		return null
	}
}

function required(name: string): string {
	const value = process.env[name]
	if (!value) {
		throw new Error(
			`${name} is not set. Copy .env.example to .env and fill it in.`,
		)
	}
	return value
}

const google =
	process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
		? {
				clientId: process.env.GOOGLE_CLIENT_ID,
				clientSecret: process.env.GOOGLE_CLIENT_SECRET,
			}
		: null

export const env = {
	databaseUrl: required("DATABASE_URL"),
	/** Where the browser app runs. CORS and OAuth redirects both need it. */
	appOrigin: setting("APP_ORIGIN") ?? "http://localhost:5173",
	/** Where this API is reachable. Google redirects back to it. */
	apiOrigin: setting("API_ORIGIN") ?? "http://localhost:8787",
	port: Number(setting("PORT") ?? 8787),
	/* Secure cookies need HTTPS. Development runs on http://localhost, so the
	   flag comes off there and nowhere else. */
	production: process.env.NODE_ENV === "production",
	/* Whether the browser will treat the app and the API as one site. Two
	   hosts, as a Vercel front end and a Render API are, means the session
	   cookie has to say SameSite=None or it is never sent at all. Ports do
	   not count: a site is the host, so localhost:5173 and localhost:8787
	   are the same site. */
	crossSite: hostOf(setting("APP_ORIGIN")) !== hostOf(setting("API_ORIGIN")),
	/* Over https the cookie is Secure, whatever NODE_ENV says. A deployment
	   is https whether or not anybody remembered to set that. */
	secureCookie: (setting("API_ORIGIN") ?? "").startsWith("https://"),
	google,
	/**
	 * Which Stellar network everything signs against.
	 *
	 * SECURITY.md section 2.5 keeps testnet and mainnet apart, so this is one
	 * value read once rather than a parameter any caller can pass. A build
	 * points at one network and cannot be talked into the other mid-request.
	 */
	network: (process.env.STELLAR_NETWORK === "mainnet" ? "mainnet" : "testnet") as
		| "testnet"
		| "mainnet",
	/** Null means verification emails are logged rather than sent. */
	resendApiKey: setting("RESEND_API_KEY") ?? null,
	/* Resend's shared sender, which needs no domain of our own. Rinde does
	   not own rinde.app, and mail from a domain you cannot prove you hold is
	   mail nobody receives. */
	emailFrom: setting("EMAIL_FROM") ?? "Rinde <onboarding@resend.dev>",
	/* The header our proxy stamps the caller's address into, if any. Fly sets
	   fly-client-ip and overwrites whatever the caller sent. Empty means no
	   proxy is trusted and the socket decides. */
	clientIpHeader: (setting("CLIENT_IP_HEADER") ?? "").trim().toLowerCase(),
}

export type Env = typeof env
