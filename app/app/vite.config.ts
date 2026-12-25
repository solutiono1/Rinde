import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv } from "vite"
import { nodePolyfills } from "vite-plugin-node-polyfills"
import wasm from "vite-plugin-wasm"

/**
 * A build has to know where the API is.
 *
 * Without this the app falls back to localhost, which works on the machine
 * that built it and nowhere else, and nobody finds out until a visitor does.
 */
function requireApi(mode: string) {
	const url = loadEnv(mode, process.cwd(), "PUBLIC_").PUBLIC_API_URL
	if (!url) {
		throw new Error(
			"Set PUBLIC_API_URL to the address of the Rinde API before building. See app/.env.example.",
		)
	}
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
	if (command === "build") requireApi(mode)
	return {
	plugins: [
		react(),
		nodePolyfills({
			include: ["buffer"],
			globals: {
				Buffer: true,
			},
		}),
		wasm(),
	],
	build: {
		target: "esnext",
	},
	optimizeDeps: {
		exclude: ["@stellar/stellar-xdr-json"],
	},
	define: {
		global: "window",
	},
	envPrefix: "PUBLIC_",
	server: {
		proxy: {
			"/friendbot": {
				target: "http://localhost:8000/friendbot",
				changeOrigin: true,
			},
		},
	},
	}
})
