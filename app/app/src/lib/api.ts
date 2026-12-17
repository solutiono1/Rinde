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

/** What the server says about the account's own Stellar address. */
export type StellarAccountFromServer = {
	publicKey: string
	network: "testnet" | "mainnet"
	custodian: string
	custodyNote: string
	funded: boolean
	/** False when Horizon could not be read. The balances are then unknown, not zero. */
	chainReadable: boolean
	exists: boolean | null
	balances: { asset: string; amount: string }[]
}

/**
 * A pass through the PIN gate.
 *
 * Held in memory and nowhere else. It is single use, it expires in minutes,
 * and it only fits the one payment it was asked for, so there is nothing worth
 * keeping it for.
 */
export type SigningGrant = {
	grant: string
	action: string
	expiresAt: string
	validForMinutes: number
}

export type SigningLogEntry = {
	id: string
	action: string
	outcome: "signed" | "refused" | "failed"
	detail: string | null
	at: string
}

/**
 * The productive balance, as the server reports it.
 *
 * The rate is split in three on purpose. `grossBps` is what the fund pays,
 * `spreadBps` is what Rinde keeps, and `netBps` is what the person actually
 * earns. Showing only the last one would be honest; showing only the first
 * would not, and hiding the middle one is how every other app does it.
 */
export type FundPositionFromServer = {
	shares: string
	pending: string
	grossBps: number
	spreadBps: number
	netBps: number
	since: number | null
}

/** One place money can earn, and the truth about whether it can today. */
export type VenueFromServer = {
	key: "blend" | "benji" | "rinde-fund"
	label: string
	/** A pool is not a fund. The screen says which, because it matters. */
	kind: string
	asset: string
	configured: boolean
	active: boolean
	note: string
}

export type FundSettingsFromServer = {
	/** Cash kept back so the account can still pay a fee. */
	float: number
	/** Below this nothing moves, so small change does not pay a fee. */
	minimum: number
	/** False when these are Rinde's numbers rather than the person's. */
	chosen: boolean
}

export type FundFromServer = {
	/** Which fund is actually behind the balance. */
	fund: string
	venue: VenueFromServer["key"]
	asset: string
	/** False when it cannot be used, which is true of BENJI today. */
	configured: boolean
	/** One sentence about where the money is. Shown, not hidden. */
	note: string
	/** Every venue Rinde knows about, not only the one in use. */
	venues: VenueFromServer[]
	float: number
	minimum: number
	settings: FundSettingsFromServer
	limits: { float: { min: number; max: number }; minimum: { min: number; max: number } }
	defaults: { float: number; minimum: number }
	ready: boolean
	position: FundPositionFromServer | null
	error?: string
}

export type SweepResult =
	| { moved: false; why: string; idle: string }
	| { moved: true; amount: string; hash: string }

export type HandleVerdictFromServer =
	| { state: "free"; handle: string }
	| { state: "taken"; handle: string; message: string; suggestions: string[] }
	| { state: "reserved"; handle: string; message: string; suggestions: string[] }
	| { state: "invalid"; handle: string; message: string }

/* ----------------------------------------------------------------- calls */

export type ArrivalRow = {
	id: string
	chain: string
	chainLabel: string
	asset: string
	amount: string
	state: string
	/** What a person is shown: Spotted, Converting, On its way, Arrived, Held up. */
	stage: string
	detail: string
	explorer: string | null
	creditRef: string | null
	investRef: string | null
	seenAt: string
	updatedAt: string
	done: boolean
}

export type DoorFromServer = {
	chain: string
	label: string
	address: string
	asset: string
	explorer: string | null
	/** False when nothing on this build reads that chain yet. */
	watched: boolean
	carries: string
}

export type DoorsFromServer = {
	network: string
	doors: DoorFromServer[]
	corridor: {
		name: string
		note: string
		routes: { from: string; fromDomain: number; to: string; toDomain: number }[]
		missing: string[]
	}
}

export type CheckReport = {
	chain: string
	ok: boolean
	found: number
	problem?: string
}

export type ArrivalsFromServer = {
	arrivals: ArrivalRow[]
	open: number
}

export type CheckedArrivals = {
	checked: CheckReport[]
	driven: number
	arrivals: ArrivalRow[]
}

export type CashOutRow = {
	id: string
	asset: string
	amount: string
	fiat: string
	state: string
	/** What a person is shown: Starting, With MoonPay, Ready to send, On its way, Paid out, Stopped. */
	stage: string
	detail: string
	payoutAmount: string | null
	depositAddress: string | null
	depositMemo: string | null
	depositHash: string | null
	redeemHash: string | null
	moonpayId: string | null
	createdAt: string
	updatedAt: string
	done: boolean
}

export type OfframpFromServer = {
	/** False when no MoonPay keys are set. The screen says so rather than pretending. */
	configured: boolean
	mode: string
	widget: string
	asset: string
	limits: { minimum: number; maximum: number; live: boolean }
	missing: string[]
	webhook: { configured: boolean; toleranceSeconds: number }
	cashOuts: CashOutRow[]
}

export const api = {
	health: () =>
		call<{
			ok: boolean
			db: string
			google: boolean
			network?: string
			custodian?: string
		}>("/v1/health"),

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

	/* ------------------------------------------------------------ custody */

	pinStatus: () =>
		call<{ set: boolean; minLength: number; maxLength: number }>("/v1/custody/pin"),

	setPin: (pin: string) => call<{ set: true }>("/v1/custody/pin", { body: { pin } }),

	changePin: (current: string, next: string) =>
		call<{ set: true }>("/v1/custody/pin", {
			method: "PUT",
			body: { current, next },
		}),

	/**
	 * Confirms the PIN for one exact action.
	 *
	 * `details` has to be the same values the payment will carry, because the
	 * server hashes them into the grant. That is what stops a confirmation for
	 * a small payment being reused for a large one.
	 */
	verifyPin: (pin: string, action: string, details: Record<string, unknown>) =>
		call<SigningGrant>("/v1/custody/pin/verify", {
			body: { pin, action, details },
		}),

	stellarAccount: () => call<StellarAccountFromServer>("/v1/custody/account"),

	pay: (grant: string, destination: string, amount: string) =>
		call<{
			hash: string
			createdAccount: boolean
			/** What the payment took out of the fund. Null when it took nothing. */
			redeemed: string | null
			redeemHash: string | null
		}>("/v1/custody/pay", {
			body: { grant, destination, amount },
		}),

	fund: () => call<FundFromServer>("/v1/fund"),

	/** Puts idle cash to work. Safe to call again; it moves nothing twice. */
	sweep: () => call<SweepResult>("/v1/fund/sweep", { body: {} }),

	/**
	 * How much cash to keep back, and the smallest amount worth moving.
	 *
	 * No PIN. Nothing leaves the account either way: the worst a wrong number
	 * can do is leave money in cash, which is where it already was.
	 */
	setFundSettings: (float: number, minimum: number) =>
		call<{ settings: FundSettingsFromServer }>("/v1/fund/settings", {
			method: "PATCH",
			body: { float, minimum },
		}),

	resetFundSettings: () =>
		call<{ settings: FundSettingsFromServer }>("/v1/fund/settings", {
			method: "DELETE",
		}),

	fundDeposit: (grant: string, amount: string) =>
		call<{ amount: string; hash: string }>("/v1/fund/deposit", {
			body: { grant, amount },
		}),

	fundRedeem: (grant: string, amount: string) =>
		call<{ amount: string; hash: string }>("/v1/fund/redeem", {
			body: { grant, amount },
		}),

	/* ------------------------------------------------------- arrivals */

	/** The tracker. Real rows out of the job table, not a timer. */
	arrivals: () => call<ArrivalsFromServer>("/v1/arrivals"),

	/** One address per chain, made on first ask. */
	doors: () => call<DoorsFromServer>("/v1/arrivals/doors"),

	/**
	 * Asks every chain what landed, now.
	 *
	 * Safe to call whenever a screen opens: a sighting that already has a job
	 * creates nothing, and a job only moves from where it was.
	 */
	checkArrivals: () => call<CheckedArrivals>("/v1/arrivals/check", { body: {} }),

	/* ------------------------------------------------------- cashing out */

	/** Whether cashing out works here, what MoonPay will take, and past sales. */
	offramp: () => call<OfframpFromServer>("/v1/offramp"),

	/** Opens a sale and hands back the signed MoonPay URL to send them to. */
	startCashOut: (amount: string, fiat: string) =>
		call<{ cashOut: CashOutRow; url: string }>("/v1/offramp/start", {
			body: { amount, fiat },
		}),

	/** What MoonPay put on the redirect: where to send the XLM, and the memo. */
	cashOutDepositAddress: (
		id: string,
		moonpayId: string,
		depositAddress: string,
		depositMemo: string | null,
	) =>
		call<{ cashOut: CashOutRow; already?: boolean }>(`/v1/offramp/${id}/deposit-address`, {
			body: { moonpayId, depositAddress, depositMemo },
		}),

	/** Sends MoonPay the XLM, spending a `moonpay.deposit` grant. */
	cashOutDeposit: (id: string, grant: string) =>
		call<{
			cashOut: CashOutRow
			hash: string
			redeemed: string | null
			redeemHash: string | null
		}>(`/v1/offramp/${id}/deposit`, { body: { grant } }),

	cashOut: (id: string) => call<{ cashOut: CashOutRow }>(`/v1/offramp/${id}`),

	signingLog: () => call<{ entries: SigningLogEntry[] }>("/v1/custody/log"),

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
