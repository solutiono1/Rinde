import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

/**
 * The browser has a copy of the handle rules so the field can answer while you
 * type. A copy that drifts is worse than no copy: the field would say yes to a
 * name the server then refuses, which looks like a bug in the product rather
 * than a difference between two files.
 *
 * This test reads both and compares the parts that must not drift. It fails
 * loudly on the day somebody edits one of them.
 */

const here = dirname(fileURLToPath(import.meta.url))
const SERVER = join(here, "..", "src", "lib", "handle.ts")
const BROWSER = join(here, "..", "..", "app", "app", "src", "lib", "handle.ts")

function block(file: string, name: string) {
	const text = readFileSync(file, "utf8")
	const start = text.indexOf(`const ${name}`)
	if (start === -1) throw new Error(`${name} is missing from ${file}`)
	const open = text.indexOf("\n", start)
	const close = text.indexOf("\n}", open)
	return text
		.slice(open, close)
		.split("\n")
		.map((line) => line.trim().replace(/,$/, ""))
		.filter(Boolean)
}

describe("the two copies of the handle rules", () => {
	for (const name of ["BLOCKED_ANYWHERE", "BLOCKED_WHOLE", "SAFE_WORDS", "LEET"]) {
		it(`agree on ${name}`, () => {
			expect(block(SERVER, name)).toEqual(block(BROWSER, name))
		})
	}

	it("agree on the length rules", () => {
		const read = (file: string, name: string) =>
			readFileSync(file, "utf8").match(new RegExp(`${name} = (\\d+)`))?.[1]
		expect(read(SERVER, "MIN_LENGTH")).toBe(read(BROWSER, "MIN_LENGTH"))
		expect(read(SERVER, "MAX_LENGTH")).toBe(read(BROWSER, "MAX_LENGTH"))
	})
})
