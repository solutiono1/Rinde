import { readdir, readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { closePool, pool } from "./db.js"

/**
 * Migrations, in order, each one once.
 *
 * Plain .sql files and a table of what has run. No ORM and no migration
 * framework: the schema is the thing people will read in five years, and SQL
 * is what it is actually made of.
 */

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations")

export async function migrate(log: (line: string) => void = console.log) {
	const client = await pool.connect()
	try {
		await client.query(`
			create table if not exists migrations (
				name    text        primary key,
				ran_at  timestamptz not null default now()
			)
		`)

		const files = (await readdir(DIR)).filter((f) => f.endsWith(".sql")).sort()
		const done = new Set(
			(await client.query<{ name: string }>("select name from migrations")).rows.map(
				(r) => r.name,
			),
		)

		for (const file of files) {
			if (done.has(file)) continue
			const text = await readFile(join(DIR, file), "utf8")
			/* Each migration is one transaction. A half applied schema is worse
			   than no schema, because the next run cannot tell what is there. */
			await client.query("begin")
			try {
				await client.query(text)
				await client.query("insert into migrations (name) values ($1)", [file])
				await client.query("commit")
				log(`ran ${file}`)
			} catch (error) {
				await client.query("rollback")
				throw new Error(`${file} failed: ${(error as Error).message}`)
			}
		}
		log(`schema up to date, ${files.length} migration(s)`)
	} finally {
		client.release()
	}
}

/* Running this file directly is the `npm run migrate` path. Importing it from
   a test is the other, and that one must not close the pool. */
const invokedDirectly =
	process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]

if (invokedDirectly) {
	migrate()
		.then(() => closePool())
		.catch((error: Error) => {
			console.error(error.message)
			process.exit(1)
		})
}
