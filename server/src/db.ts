import pg from "pg"
import { env } from "./env.js"

/**
 * How much the connection to the database is trusted.
 *
 * `sslmode=require` in a connection string means encrypted and nothing more:
 * it accepts any certificate at all, so anybody who can answer for the host
 * reads every query and every password hash that crosses it. That was fine
 * while the database sat on the same machine. It is not fine now that it sits
 * in another country.
 *
 * Supabase signs with its own authority rather than a public one, so turning
 * verification on without that certificate would refuse every connection.
 * Give DATABASE_CA the certificate (the dashboard has it under Database,
 * SSL configuration) and the chain is checked properly. Setting DATABASE_SSL
 * to "verify" checks against the system authorities instead, for a database
 * whose certificate comes from a public one.
 */
function sslFor(url: string): pg.ClientConfig["ssl"] {
	const ca = process.env.DATABASE_CA?.trim()
	if (ca) return { ca, rejectUnauthorized: true }
	if ((process.env.DATABASE_SSL ?? "").trim().toLowerCase() === "verify") {
		return { rejectUnauthorized: true }
	}
	const encrypted = /sslmode=(require|prefer|verify)/.test(url)
	if (encrypted && env.production) {
		console.warn(
			"Database traffic is encrypted but the certificate is not checked. Set DATABASE_CA to the database's certificate authority, or DATABASE_SSL=verify where a public authority signs it.",
		)
	}
	return encrypted ? { rejectUnauthorized: false } : undefined
}

/**
 * One pool for the process.
 *
 * Every query in this codebase goes through `sql`, which is a parameterised
 * query and nothing else. There is no string interpolation of values anywhere,
 * so there is no place for an injection to start.
 */
export const pool = new pg.Pool({
	connectionString: env.databaseUrl,
	ssl: sslFor(env.databaseUrl),
	max: 10,
	idleTimeoutMillis: 30_000,
	/* A database that has stopped answering should fail the request, not hold
	   a socket open behind it until somebody notices. */
	connectionTimeoutMillis: 10_000,
})

/* An idle connection that drops, which every hosted Postgres does sooner or
   later, is emitted here. With nobody listening Node treats it as fatal and
   takes the whole API down. The pool has already thrown the connection away. */
pool.on("error", (error) => {
	console.error("An idle database connection dropped", error.message)
})

export async function sql<T extends object = Record<string, unknown>>(
	text: string,
	params: unknown[] = [],
): Promise<T[]> {
	const result = await pool.query(text, params)
	return result.rows as T[]
}

/** The first row, or null. For the many lookups that expect one or none. */
export async function one<T extends object = Record<string, unknown>>(
	text: string,
	params: unknown[] = [],
): Promise<T | null> {
	const rows = await sql<T>(text, params)
	return rows[0] ?? null
}

/** Runs the callback inside a transaction, rolling back on any throw. */
export async function transaction<T>(
	run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
	const client = await pool.connect()
	try {
		await client.query("begin")
		const value = await run(client)
		await client.query("commit")
		return value
	} catch (error) {
		await client.query("rollback")
		throw error
	} finally {
		client.release()
	}
}

export async function closePool() {
	await pool.end()
}
