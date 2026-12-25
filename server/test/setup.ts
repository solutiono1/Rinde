/**
 * Every test in this package runs against a real Postgres.
 *
 * Not a fake, not an in-memory stand-in. The whole point of this layer is the
 * unique index and the transaction behaviour, and neither of those is real
 * anywhere but in the database itself.
 */
process.env.DATABASE_URL ??= "postgres://rinde@127.0.0.1:5433/rinde_test"
process.env.NODE_ENV ??= "test"

/* The local custodian needs a master key. Tests use a fixed one so a failure
   is reproducible, and it guards nothing real: the keys it wraps are testnet
   keys generated inside the test run. */
process.env.CUSTODY_MASTER_KEY ??= "test-only-custody-master-key"

/* The stand-in fund, asked for by name. The default is Blend, a live pool on
   testnet, and these tests must not depend on what that pool is doing today.
   Blend has its own file, which picks it explicitly. */
process.env.FUND_VENUE ??= "rinde-fund"
