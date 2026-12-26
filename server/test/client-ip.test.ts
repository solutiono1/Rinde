import { afterEach, describe, expect, it, vi } from "vitest"

/* env is read when the module loads, so each case imports it fresh. */
const metaWith = async (header: string | undefined) => {
	vi.resetModules()
	if (header === undefined) vi.stubEnv("CLIENT_IP_HEADER", "")
	else vi.stubEnv("CLIENT_IP_HEADER", header)
	return (await import("../src/middleware.js")).meta
}

const caller = (headers: Record<string, string>) => ({
	req: { header: (name: string) => headers[name.toLowerCase()] },
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe("the address a caller is held to", () => {
	it("ignores x-forwarded-for when no proxy is trusted", async () => {
		const meta = await metaWith(undefined)
		/* Anyone can send this header. If it counted, one person could spend
		   every rate limit in the building by changing it each time. */
		expect(meta(caller({ "x-forwarded-for": "9.9.9.9" })).ip).toBeNull()
	})

	it("reads the header the proxy is configured to stamp", async () => {
		const meta = await metaWith("fly-client-ip")
		expect(meta(caller({ "fly-client-ip": "5.6.7.8" })).ip).toBe("5.6.7.8")
	})

	it("still ignores x-forwarded-for when another header is trusted", async () => {
		const meta = await metaWith("fly-client-ip")
		expect(meta(caller({ "x-forwarded-for": "9.9.9.9" })).ip).toBeNull()
	})

	it("takes the first address when the proxy appends a list", async () => {
		const meta = await metaWith("fly-client-ip")
		expect(meta(caller({ "fly-client-ip": "5.6.7.8, 10.0.0.1" })).ip).toBe("5.6.7.8")
	})
})
