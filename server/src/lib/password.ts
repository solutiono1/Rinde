import { randomBytes, timingSafeEqual } from "node:crypto"
import { argon2id, argon2Verify } from "hash-wasm"

/**
 * Argon2id, as SECURITY.md section 5 requires.
 *
 * The parameters below are OWASP's current second recommendation: 19 MiB of
 * memory, two passes, one lane. Memory is the expensive part for an attacker
 * with a GPU, which is the whole reason to use Argon2 rather than something
 * that only costs CPU time.
 */
const MEMORY_KIB = 19456
const ITERATIONS = 2
const PARALLELISM = 1

export const MIN_PASSWORD_LENGTH = 12

export async function hashPassword(password: string): Promise<string> {
	return argon2id({
		password,
		salt: randomBytes(16),
		memorySize: MEMORY_KIB,
		iterations: ITERATIONS,
		parallelism: PARALLELISM,
		hashLength: 32,
		outputType: "encoded",
	})
}

/**
 * True when the password matches.
 *
 * `hash` is null for an account that has only ever used Google. We still burn
 * the time a real verify would take, so the response cannot tell an attacker
 * whether an address exists or how it signs in.
 */
export async function verifyPassword(
	password: string,
	hash: string | null,
): Promise<boolean> {
	if (!hash) {
		await hashPassword(password)
		return false
	}
	try {
		return await argon2Verify({ password, hash })
	} catch {
		return false
	}
}

/** Constant time compare for anything that is not a password hash. */
export function safeEqual(a: string, b: string) {
	const left = Buffer.from(a)
	const right = Buffer.from(b)
	if (left.length !== right.length) return false
	return timingSafeEqual(left, right)
}
