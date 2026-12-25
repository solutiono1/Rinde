import { ContractNotHere, StrangeToken } from "./ids.js"
import { NoSuchPerson } from "./people.js"
import { ContractRefused, SorobanUnconfirmed, SorobanUnreachable } from "../soroban.js"

/**
 * A contract's error number, in words.
 *
 * Each contract numbers its own refusals from one, so the tables are kept
 * apart and picked by which contract was called. Merging them would answer
 * leash #6 "over cap" with split #6 "you are not on that split", which is
 * worse than no message at all.
 */
export function refusalFrom(
	error: unknown,
	table: Record<number, string>,
): { error: string } | null {
	if (error instanceof ContractRefused && error.code !== null) {
		return { error: table[error.code] ?? "That did not go through. Nothing moved." }
	}
	if (error instanceof StrangeToken) return { error: error.message }
	if (error instanceof SorobanUnconfirmed) return { error: error.message }
	if (error instanceof ContractNotHere) return { error: error.message }
	if (error instanceof NoSuchPerson) return { error: error.message }
	if (error instanceof SorobanUnreachable) {
		return { error: "Could not reach Stellar just now. Nothing moved." }
	}
	return null
}
