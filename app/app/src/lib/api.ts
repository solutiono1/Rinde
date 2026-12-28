/**
 * The browser half of the API client.
 *
 * Every call carries the session cookie, which the browser holds and this code
 * cannot read: it is HttpOnly, which is the point. Nothing here decides who
 * you are. It asks the server and reports the answer.
 *
 * The base URL is PUBLIC_API_URL. Only `npm run dev` may leave it out: a build
 * that shipped without one would quietly look for the API on the visitor's own
 * machine, so vite.config.ts refuses to make it.
 */

const BASE =
	(import.meta.env.PUBLIC_API_URL as string | undefined)?.replace(/\/+$/, "") ||
	"http://localhost:8787"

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

	let body: unknown = null
	try {
		const text = await res.text()
		body = text ? (JSON.parse(text) as unknown) : null
	} catch {
		/* A host's own error page, or a reply cut off half way. Either way it
		   was not Rinde answering. */
		if (res.ok) throw new ApiUnreachable()
	}

	if (!res.ok) {
		const message =
			(body as { error?: string } | null)?.error ?? `Request failed (${res.status}).`
		throw new ApiError(res.status, message, body)
	}
	return body as T
}

/* ------------------------------------------------------------------ shapes */

/* ---------------------------------------------------- leash, pledge, split */

export type LeashRow = {
	id: number
	owner: string
	spender: string
	cap: string
	spent: string
	left: string
	expiresAt: number
	label: string
	revoked: boolean
	expired: boolean
	ownerName: string | null
	spenderName: string | null
	/** One word, worked out by the server so no two screens disagree. */
	state: "Cut" | "Ran out" | "Used up" | "Live"
}

export type LeashesFromServer = {
	ready: boolean
	/** Ones you opened. */
	leashes: LeashRow[]
	/** Ones somebody opened for you, which only you can spend. */
	held: LeashRow[]
	error?: string
}

export type PledgeRow = {
	id: number
	owner: string
	amount: string
	goal: string
	witness: string
	forfeitTo: string
	deadline: number
	status: "pending" | "kept" | "broken" | "slashed"
	stage: string
	resolvable: boolean
	openToKeepersAt: number
	ownerName: string | null
	witnessName: string | null
	forfeitToName: string | null
	mine: boolean
	yoursToCall: boolean
}

export type PledgesFromServer = {
	ready: boolean
	graceSeconds?: number
	pledges: PledgeRow[]
	/** Ones you are the witness on, which only you can call. */
	witnessing: PledgeRow[]
	error?: string
}

export type SplitShareRow = {
	member: string
	amount: string
	settled: boolean
	name: string | null
	you: boolean
}

export type SplitRow = {
	id: number
	creator: string
	description: string
	total: string
	outstanding: string
	createdAt: number
	shares: SplitShareRow[]
	creatorName: string | null
	yours: boolean
	youOwe: string | null
	settled: boolean
}

export type SplitsFromServer = {
	ready: boolean
	maxMembers?: number
	wrote: SplitRow[]
	owe: SplitRow[]
	error?: string
}



export type ApiAccount = {
	id: string
	email: string
	name: string
	emailVerifiedAt: string | null
	hasPassword: boolean
	createdAt: string
	/** The currency balances are read in. Null means never chosen. */
	displayCurrency: string | null
}

export type Me = {
	account: ApiAccount
	handle: string | null
	session: { id: string; expiresAt: string }
	/** What they agreed to, and whether the terms have moved since. */
	consent: {
		acceptedAt: string | null
		version: string | null
		ageConfirmedAt: string | null
		current: boolean
	}
	/** Mail that is not about their own account. Off unless they said yes. */
	news: boolean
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
/**
 * A share, and what the book will pay for it.
 *
 * `disclosure` is not decoration. The asset is one Rinde minted on the testnet
 * with nothing behind it, and the server sends that sentence with every read so
 * no screen can show the number without it.
 */
export type StockFromServer = {
	configured: boolean
	note?: string
	asset?: { code: string; issuer: string; label: string }
	held?: string
	quote?: { bid: string | null; ask: string | null }
	worth?: string | null
	disclosure?: string
}

export type FundPositionFromServer = {
	shares: string
	pending: string
	/**
	 * What the position is worth now, less what we put into it.
	 *
	 * Blend pays interest by moving the share price rather than handing out
	 * a second balance, so there is no running total to read off the chain.
	 * Null means we have no record of money going in, which is not the same
	 * as having earned nothing, and the screen must not round it to zero.
	 */
	earned: string | null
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

/**
 * A loan drawn against the position, as the server reports it.
 *
 * `available: false` is not an error. Most venues hold a balance and have no
 * lending market behind them, and that is a fact about the venue rather than
 * something the person did wrong.
 */
export type LoanFromServer =
	| { available: false; why: string }
	| {
			available: true
			/** What is owed, in the borrowed asset. */
			debt: string
			/** What the position is worth, in the borrowed asset. */
			collateral: string
			/** What could still be drawn, after Rinde's own cap. */
			borrowable: string
			/** How much of the position can leave without breaching the cap. */
			redeemable: string
			ltv: number
			maxLtv: number
			rateBps: number
			asset: string
	  }

export type AssetCode = "XLM" | "USDC"

export type SweepResult =
	| { moved: false; why: string; idle: string }
	| { moved: true; amount: string; hash: string }

export type HandleVerdictFromServer =
	| { state: "free"; handle: string }
	| { state: "taken"; handle: string; message: string; suggestions: string[] }
	| { state: "reserved"; handle: string; message: string; suggestions: string[] }
	| { state: "invalid"; handle: string; message: string }

/* ----------------------------------------------------------------- calls */

/** One movement of money, as the ledger recorded it. */
export type ActivityRow = {
	id: string
	direction: "in" | "out"
	kind: "payment" | "fund" | "loan" | "leash" | "pledge" | "split" | "contract"
	asset: AssetCode
	amount: string
	party: string | null
	partyName: string | null
	hash: string
	at: string
}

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
	/** False when money put here cannot be moved off that chain yet. */
	crosses: boolean
}

export type DoorsFromServer = {
	network: string
	doors: DoorFromServer[]
	corridor: {
		name: string
		note: string
		routes: { from: string; fromDomain: number; to: string; toDomain: number }[]
		gas: { chain: string; label: string; address: string | null; balance: string | null }[]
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

	/**
	 * Signing up, with the agreement in the same request.
	 *
	 * The two flags are not decoration: the server refuses without them and
	 * writes down the date and the version it showed, so "they agreed" can
	 * always be answered with "to what, and when".
	 */
	signUp: (email: string, password: string, name?: string) =>
		call<{ account: ApiAccount }>("/v1/auth/signup", {
			body: {
				email,
				password,
				acceptedTerms: true,
				ageConfirmed: true,
				...(name ? { name } : {}),
			},
		}),

	/** News, which is off until somebody turns it on. */
	setNews: (news: boolean) => call<{ news: boolean }>("/v1/me/mail", {
		method: "PATCH",
		body: { news },
	}),

	/** Deletes the account and everything tied to it. Needs the PIN. */
	deleteAccount: (grant: string) =>
		call<{ deleted: true }>("/v1/me", { method: "DELETE", body: { grant } }),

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

	/**
	 * Asks the testnet faucet for more XLM.
	 *
	 * No PIN, because nothing leaves. The hash is a real transaction on the
	 * ledger, so it is worth showing.
	 */
	topUp: () =>
		call<{ hash: string; balances: { asset: string; amount: string }[]; chainReadable: boolean }>(
			"/v1/custody/top-up",
			{ body: {} },
		),

	pay: (
		grant: string,
		destination: string,
		amount: string,
		asset: AssetCode,
		memo: string,
	) =>
		call<{
			hash: string
			createdAccount: boolean
			/** What the payment took out of the fund. Null when it took nothing. */
			redeemed: string | null
			/** What it borrowed instead, which is the point of borrowing. */
			borrowed: string | null
			redeemHash: string | null
		}>("/v1/custody/pay", {
			body: { grant, destination, amount, asset, ...(memo ? { memo } : {}) },
		}),

	/** What the ledger says came in and went out. */
	activity: () =>
		call<{ ready: boolean; entries: ActivityRow[]; error?: string }>("/v1/custody/activity"),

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

	stock: () => call<StockFromServer>("/v1/stocks"),

	/** Buys the share with XLM already in the account. */
	stockBuy: (grant: string, amount: string) =>
		call<{ spent: string; hash: string }>("/v1/stocks/buy", {
			body: { grant, amount },
		}),

	/**
	 * Pays someone an exact amount of XLM out of the share.
	 *
	 * `amount` is what the other person receives, never what the share costs.
	 * What it cost comes back as `sold`, read off the ledger after the fact,
	 * because only the fill is the truth.
	 */
	stockSpend: (grant: string, destination: string, amount: string, memo: string) =>
		call<{ paid: string; sold: string; hash: string }>("/v1/stocks/spend", {
			body: { grant, destination, amount, ...(memo ? { memo } : {}) },
		}),

	fundDeposit: (grant: string, amount: string) =>
		call<{ amount: string; hash: string }>("/v1/fund/deposit", {
			body: { grant, amount },
		}),

	fundRedeem: (grant: string, amount: string) =>
		call<{ amount: string; hash: string }>("/v1/fund/redeem", {
			body: { grant, amount },
		}),

	loan: () => call<LoanFromServer>("/v1/fund/loan"),

	fundBorrow: (grant: string, amount: string) =>
		call<{ amount: string; hash: string }>("/v1/fund/borrow", {
			body: { grant, amount },
		}),

	/** `amount` may be "all", which clears the loan and the interest on it. */
	fundRepay: (grant: string, amount: string) =>
		call<{ amount: string; hash: string }>("/v1/fund/repay", {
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

	/* ------------------------------------------------- leash, pledge, split */

	/**
	 * A handle, as an address.
	 *
	 * Asked before the PIN, because the grant is hashed against the resolved
	 * address. Takes a handle with or without the at sign, or an address.
	 */
	person: (who: string) =>
		call<{ handle: string | null; address: string; rinde: boolean }>(
			`/v1/people/${encodeURIComponent(who)}`,
		),

	/** Every leash this account opened, straight off the contract. */
	leashes: () => call<LeashesFromServer>("/v1/leash"),

	/** Opens one. Moves no money: a leash is permission, not a transfer. */
	createLeash: (
		grant: string,
		input: { spender: string; cap: string; expiresAt: number; label: string },
	) => call<{ hash: string; leashes: LeashRow[] }>("/v1/leash", { body: { grant, ...input } }),

	/** Cuts one. The allowance goes to zero in the same transaction. */
	revokeLeash: (id: number, grant: string) =>
		call<{ hash: string; leashes: LeashRow[] }>(`/v1/leash/${id}/revoke`, { body: { grant } }),

	/** Spending against a leash somebody opened for you. */
	spendLeash: (id: number, grant: string, to: string, amount: string) =>
		call<{ hash: string; left: string; leash: LeashRow }>(`/v1/leash/${id}/spend`, {
			body: { grant, to, amount },
		}),

	pledges: () => call<PledgesFromServer>("/v1/pledge"),

	/** Locks the money in the contract. Redeems from the fund if it has to. */
	createPledge: (
		grant: string,
		input: {
			amount: string
			goal: string
			witness: string
			forfeitTo: string
			deadline: number
		},
	) =>
		call<{
			hash: string
			redeemed: string | null
			redeemHash: string | null
			pledges: PledgeRow[]
		}>("/v1/pledge", { body: { grant, ...input } }),

	/** The witness speaking, after the deadline and not before. */
	resolvePledge: (id: number, grant: string, kept: boolean) =>
		call<{ hash: string; pledge: PledgeRow }>(`/v1/pledge/${id}/resolve`, {
			body: { grant, kept },
		}),

	splits: () => call<SplitsFromServer>("/v1/split"),

	/** Writes the tab down. Nothing moves until somebody settles. */
	createSplit: (
		grant: string,
		input: { description: string; owed: { who: string; amount: string }[] },
	) => call<{ hash: string; wrote: SplitRow[] }>("/v1/split", { body: { grant, ...input } }),

	/** Paying your own share, straight to whoever wrote the tab. */
	settleSplit: (id: number, grant: string) =>
		call<{
			hash: string
			redeemed: string | null
			redeemHash: string | null
			split: SplitRow
		}>(`/v1/split/${id}/settle`, { body: { grant } }),

	signingLog: () => call<{ entries: SigningLogEntry[] }>("/v1/custody/log"),

	/**
	 * Where the browser goes to start Google sign-in. A full navigation.
	 *
	 * `consented` rides along because the account may not exist yet: the
	 * server will not make one at the other end without it.
	 */
	googleUrl: (redirect = "/home", consented = false) =>
		`${BASE}/v1/auth/google?redirect=${encodeURIComponent(redirect)}` +
		(consented ? "&consent=1" : ""),
}
