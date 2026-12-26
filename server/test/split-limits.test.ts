import { describe, expect, it } from "vitest"
import {
	MAX_DESCRIPTION,
	MAX_OWED_SHOWN,
	newestFirst,
	shortDescription,
} from "../src/contracts/split.js"

/**
 * Each test is named after what it stops happening.
 *
 * The split contract is open to anybody, which is the point: a tab is only
 * useful if the person who paid can write one without asking us. It also
 * means a stranger can name you on a tab they invented, with whatever words
 * they like. They cannot take a penny that way. They could fill your screen.
 */
describe("what a stranger can put on your screen", () => {
	it("cuts a wall of text down to a line", () => {
		const cut = shortDescription("x".repeat(5_000))
		expect(cut.length).toBe(MAX_DESCRIPTION)
		expect(cut.endsWith("\u2026")).toBe(true)
	})

	it("leaves an ordinary description exactly as it was written", () => {
		expect(shortDescription("Dinner at Ada's")).toBe("Dinner at Ada's")
	})

	it("flattens the newlines somebody used to make one tab fill the page", () => {
		expect(shortDescription("buy\n\n\n   now   \n\n")).toBe("buy now")
	})

	it("shows the newest tabs rather than whichever the chain returned first", () => {
		const tabs = [
			{ createdAt: 10, id: "old" },
			{ createdAt: 30, id: "new" },
			{ createdAt: 20, id: "mid" },
		]
		expect(newestFirst(tabs).map((t) => t.id)).toEqual(["new", "mid", "old"])
	})

	it("stops a flood at a readable number", () => {
		const flood = Array.from({ length: 5_000 }, (_, i) => ({ createdAt: i }))
		expect(newestFirst(flood)).toHaveLength(MAX_OWED_SHOWN)
		/* The newest survive, not the first thousand somebody sent. */
		expect(newestFirst(flood)[0]!.createdAt).toBe(4_999)
	})
})
