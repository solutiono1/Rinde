/**
 * The browser half of the API client.
 *
 * Every call carries the session cookie, which the browser holds and this code
 * cannot read: it is HttpOnly, which is the point. Nothing here decides who
 * you are. It asks the server and reports the answer.
 *
 * The base URL is VITE_API_URL when set, and localhost otherwise, so a build
 * pointed at a deployed API needs one environment variable and no code change.
 */

const BASE =
	(import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8787"

export class ApiError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		public readonly body: unknown = null,
	) {
		super(message)
	}
}

/** The server is not answering at all. Different from it saying no. */
export class ApiUnreachable extends Error {
	constructor() {
		super("Cannot reach the Rinde API.")
	}
}

type Options = { method?: string; body?: unknown; signal?: AbortSignal }

export async function call<T>(path: string, options: Options = {}): Promise<T> {
	const method = options.method ?? (options.body === undefined ? "GET" : "POST")

	let res: Response
	try {
		res = await fetch(`${BASE}${path}`, {
			method,
			/* Without this the cookie is neither sent nor stored, and every
			   request looks like a stranger's. */
			credentials: "include",
			headers:
				options.body === undefined
					? undefined
					: { "Content-Type": "application/json" },
			body: options.body === undefined ? undefined : JSON.stringify(options.body),
			signal: options.signal,
		})
	} catch (error) {
		if ((error as Error).name === "AbortError") throw error
		throw new ApiUnreachable()
	}

	const text = await res.text()
	const body = text ? (JSON.parse(text) as unknown) : null

	if (!res.ok) {
		const message =
			(body as { error?: string } | null)?.error ?? `Request failed (${res.status}).`
		throw new ApiError(res.status, message, body)
	}
	return body as T
}

/* ------------------------------------------------------------------ shapes */

export type ApiAccount = {
	id: string
	email: string
	name: string
	emailVerifiedAt: string | null
	hasPassword: boolean
	createdAt: string
}

export type Me = {
	account: ApiAccount
	handle: string | null
	session: { id: string; expiresAt: string }
}

export type HandleVerdictFromServer =
	| { state: "free"; handle: string }
	| { state: "taken"; handle: string; message: string; suggestions: string[] }
	| { state: "reserved"; handle: string; message: string; suggestions: string[] }
	| { state: "invalid"; handle: string; message: string }

/* ----------------------------------------------------------------- calls */

export const api = {
	health: () =>
		call<{ ok: boolean; db: string; google: boolean }>("/v1/health"),

	me: () => call<Me>("/v1/me"),

	signUp: (email: string, password: string, name?: string) =>
		call<{ account: ApiAccount }>("/v1/auth/signup", {
			body: { email, password, ...(name ? { name } : {}) },
		}),

	logIn: (email: string, password: string) =>
		call<{ account: ApiAccount }>("/v1/auth/login", { body: { email, password } }),

	logOut: () => call<{ ok: true }>("/v1/auth/logout", { method: "POST" }),

	logOutEverywhere: () =>
		call<{ ok: true; signedOut: number }>("/v1/auth/logout-all", { method: "POST" }),

	checkHandle: (handle: string, signal?: AbortSignal) =>
		call<HandleVerdictFromServer>(
			`/v1/handles/${encodeURIComponent(handle)}`,
			{ signal },
		),

	claimHandle: (handle: string) =>
		call<{ handle: string }>("/v1/me/handle", { body: { handle } }),

	setName: (name: string) =>
		call<{ account: ApiAccount }>("/v1/me", { method: "PATCH", body: { name } }),

	/** Where the browser goes to start Google sign-in. A full navigation. */
	googleUrl: (redirect = "/home") =>
		`${BASE}/v1/auth/google?redirect=${encodeURIComponent(redirect)}`,
}

/**
 * Is there a server at all?
 *
 * Asked once at boot. The answer decides whether the app runs against the API
 * or against its own demo data, and the app says which out loud rather than
 * quietly pretending either way.
 */
export async function serverIsUp() {
	try {
		const health = await api.health()
		return health.ok === true
	} catch {
		return false
	}
}
