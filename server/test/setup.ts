/**
 * Every test in this package runs against a real Postgres.
 *
 * Not a fake, not an in-memory stand-in. The whole point of this layer is the
 * unique index and the transaction behaviour, and neither of those is real
 * anywhere but in the database itself.
 */
process.env.DATABASE_URL ??= "postgres://rinde@127.0.0.1:5433/rinde_test"
process.env.NODE_ENV ??= "test"
