import type { ActivityRow } from "./api"
import { short } from "./money"

/** What a row in the history says, so Home and Wallet say the same thing. */
export function describe(row: ActivityRow): string {
	const who = row.partyName ? `@${row.partyName}` : row.party ? short(row.party) : "Stellar"
	const out = row.direction === "out"
	switch (row.kind) {
		case "fund":
			return out ? "Put to work" : "Taken out of earning"
		case "loan":
			return out ? "Loan paid back" : "Borrowed"
		case "pledge":
			return out ? "Locked in a pledge" : "Pledge paid out"
		default:
			return out ? `Sent to ${who}` : `Received from ${who}`
	}
}

export function when(iso: string) {
	return new Date(iso).toLocaleString("en-GB", {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	})
}
