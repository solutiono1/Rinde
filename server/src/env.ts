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
	emailFrom: setting("EMAIL_FROM") ?? "Rinde <hello@rinde.app>",
}

export type Env = typeof env
