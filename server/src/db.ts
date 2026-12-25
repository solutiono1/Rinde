import pg from "pg"
import { env } from "./env.js"

/**
 * One pool for the process.
 *
 * Every query in this codebase goes through `sql`, which is a parameterised
 * query and nothing else. There is no string interpolation of values anywhere,
 * so there is no place for an injection to start.
 */
export const pool = new pg.Pool({
	connectionString: env.databaseUrl,
	max: 10,
	idleTimeoutMillis: 30_000,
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
