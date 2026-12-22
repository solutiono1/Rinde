import { randomBytes, createHash } from "node:crypto"

/**
 * Opaque identifiers.
 *
 * Base32 without the letters that get misread (i, l, o, u), so an id can be
 * read down a phone line or out of a log without anybody guessing wrong, and
 * so no accidental word shows up in one.
 */
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz"

function encode(bytes: Buffer) {
	let out = ""
	for (const byte of bytes) out += ALPHABET[byte % ALPHABET.length]
	return out
}

/** A public id, e.g. an account or session row key. */
export function newId(prefix: string, length = 22) {
	return `${prefix}_${encode(randomBytes(length))}`
}

/**
 * A session token. 32 bytes of randomness, which is the number that matters:
 * the alphabet only decides how it looks.
 */
export function newToken() {
	return encode(randomBytes(32))
}

/** What we store instead of the token itself. */
export function hashToken(token: string) {
	return createHash("sha256").update(token).digest("hex")
}
