/**
 * Session storage for the signed in state.
 *
 * SECURITY.md section 5 locks the real mechanism: both sign in paths converge
 * on one session cookie that our own backend issues, HttpOnly, Secure,
 * SameSite=Lax, short lived with rotation. A browser cannot set an HttpOnly
 * cookie, and there is no backend yet, so this file does the half that runs in
 * the browser and nothing more:
 *
 *   - a `rinde_session` cookie carrying an opaque id, which is the field the
 *     server will own and re-issue on day one,
 *   - the account itself in localStorage, which the server will replace with a
 *     `/me` call against that cookie.
 *
 * Read it as a stand-in with the right shape, not as security. Nothing here is
 * a credential and nothing here is trusted: it only decides which screen you
 * land on. The PIN gate is a separate lock and stays separate (SECURITY.md
 * section 2.3).
 */

const COOKIE = "rinde_session"
const ACCOUNT_KEY = "rinde.session"
const DIRECTORY_KEY = "rinde.accounts"
const DAYS = 7

export type AuthMethod = "google" | "email"

export interface StoredAccount {
	v: 1
	id: string
	method: AuthMethod
	email: string
	handle: string
	name: string
	pinSet: boolean
	funded: boolean
}

/** One row per account this browser has seen, so Log in can greet you. */
export interface KnownAccount {
	email: string
	name: string
	handle: string
	method: AuthMethod
}

function canUseStorage() {
	try {
		return typeof window !== "undefined" && !!window.localStorage
	} catch {
		return false
	}
}

function newId() {
	const c = globalThis.crypto
	if (c && "randomUUID" in c) return c.randomUUID()
	return `s_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
}

export function readCookie(name: string): string | null {
	if (typeof document === "undefined") return null
	const hit = document.cookie
		.split("; ")
		.find((part) => part.startsWith(`${name}=`))
	return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null
}

function writeCookie(value: string) {
	if (typeof document === "undefined") return
	const expires = new Date(Date.now() + DAYS * 86400_000).toUTCString()
	const secure = window.location.protocol === "https:" ? "; Secure" : ""
	document.cookie = `${COOKIE}=${encodeURIComponent(value)}; Path=/; Expires=${expires}; SameSite=Lax${secure}`
}

function dropCookie() {
	if (typeof document === "undefined") return
	document.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

/**
 * The account this browser is signed in as, or null.
 *
 * Both halves have to agree. If the cookie expired, the stored account is
 * stale and is thrown away, which is exactly what the server will do when it
 * stops recognising the cookie.
 */
export function readSession(): StoredAccount | null {
	if (!canUseStorage()) return null
	const id = readCookie(COOKIE)
	if (!id) {
		window.localStorage.removeItem(ACCOUNT_KEY)
		return null
	}
	try {
		const raw = window.localStorage.getItem(ACCOUNT_KEY)
		if (!raw) return null
		const parsed = JSON.parse(raw) as StoredAccount
		if (parsed.v !== 1 || parsed.id !== id) return null
		return parsed
	} catch {
		return null
	}
}

/** Starts or refreshes the session, and files the account in the directory. */
export function writeSession(account: Omit<StoredAccount, "v" | "id"> & { id?: string }) {
	if (!canUseStorage()) return
	const id = account.id ?? readCookie(COOKIE) ?? newId()
	const full: StoredAccount = { ...account, v: 1, id }
	window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify(full))
	writeCookie(id)
	if (full.email) {
		const list = listKnownAccounts().filter((a) => a.email !== full.email)
		list.unshift({
			email: full.email,
			name: full.name,
			handle: full.handle,
			method: full.method,
		})
		window.localStorage.setItem(DIRECTORY_KEY, JSON.stringify(list.slice(0, 5)))
	}
}

/** Signs out of this browser. The directory survives, the way Google's does. */
export function clearSession() {
	dropCookie()
	if (canUseStorage()) window.localStorage.removeItem(ACCOUNT_KEY)
}

export function listKnownAccounts(): KnownAccount[] {
	if (!canUseStorage()) return []
	try {
		const raw = window.localStorage.getItem(DIRECTORY_KEY)
		return raw ? (JSON.parse(raw) as KnownAccount[]) : []
	} catch {
		return []
	}
}

export function findKnownAccount(email: string): KnownAccount | null {
	const needle = email.trim().toLowerCase()
	return listKnownAccounts().find((a) => a.email.toLowerCase() === needle) ?? null
}

/** Forgets every account this browser has seen. Used by Reset demo. */
export function forgetEverything() {
	clearSession()
	if (canUseStorage()) window.localStorage.removeItem(DIRECTORY_KEY)
}


/* ----------------------------------------------------------- demo money

   One flag, and only a flag. Once the API is answering, identity comes from
   the server and nothing about the account is written here. What is still
   local is whether the demo balance was loaded, which is a fact about this
   browser's demo and not about the account.

   It goes when the money half of the backend exists. */

const DEMO_FUNDED_KEY = "rinde.demoFunded"

export function readDemoFunded() {
	try {
		return window.localStorage.getItem(DEMO_FUNDED_KEY) === "1"
	} catch {
		return false
	}
}

export function writeDemoFunded(funded: boolean) {
	try {
		if (funded) window.localStorage.setItem(DEMO_FUNDED_KEY, "1")
		else window.localStorage.removeItem(DEMO_FUNDED_KEY)
	} catch {
		// Storage off. The demo simply starts empty next time.
	}
}
