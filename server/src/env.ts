/**
 * Configuration, read once and checked once.
 *
 * A missing DATABASE_URL should stop the process at boot with a sentence a
 * person can act on, not fail later inside a request with a stack trace.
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

export const env = {
	databaseUrl: required("DATABASE_URL"),
	appOrigin: process.env.APP_ORIGIN ?? "http://localhost:5173",
	port: Number(process.env.PORT ?? 8787),
	/* Secure cookies need HTTPS. Development runs on http://localhost, so the
	   flag comes off there and nowhere else. */
	production: process.env.NODE_ENV === "production",
}

export type Env = typeof env
