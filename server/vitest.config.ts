import { defineConfig } from "vitest/config"

export default defineConfig({
	test: {
		/* These tests talk to a real Postgres. They share one database, so they
		   run one file at a time rather than fighting over the same rows. */
		fileParallelism: false,
		setupFiles: ["test/setup.ts"],
		testTimeout: 20_000,
	},
})
