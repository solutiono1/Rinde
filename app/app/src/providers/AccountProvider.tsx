import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import type { ReactNode } from "react"
import { claimHandleLocally } from "../lib/handle"
import { ApiError, ApiUnreachable, api, serverIsUp } from "../lib/api"
import type { AssetCode, FundFromServer, LoanFromServer } from "../lib/api"
import {
	clearSession,
	findKnownAccount,
	forgetEverything,
	readDemoFunded,
	readSession,
	writeDemoFunded,
	writeSession,
} from "../lib/session"

/**
 * One account's state, read from the server when there is one.
 *
 * This began as a client-side stand-in written before the backend existed,
 * and the name said so for longer than it was true. It is now the place the
 * app asks the API who you are, what you hold, what is earning, and what
 * moved: signing up, signing in, the handle, the PIN, the Stellar account
 * and its balance, the fund position, and paying a handle all go through
 * here and reach real endpoints.
 *
 * What is still a stand-in, and the reason this file keeps two modes at all:
 * when the server cannot be reached, `online` goes false and the screens
 * fall back to demo numbers rather than showing a balance of nothing and
 * implying the money is gone. Those numbers live in the DEMO_ constants
 * below, they are only ever loaded behind a flag the browser sets, and
 * anything built on them is marked so a screen never mixes the two.
 *
 * Activity, goals, notifications and agent passes have no endpoint yet and
 * are local for now.
 */

export type { AuthMethod } from "../lib/session"
import type { AuthMethod } from "../lib/session"

/** A handle worn as a name: first letter up, the rest as typed. */
function asName(handle: string) {
	return handle ? handle.charAt(0).toUpperCase() + handle.slice(1) : ""
}

export type OnboardingStep =
	| "anonymous"
	| "signedUp"
	| "handleSet"
	| "pinSet"
	| "accountReady"

export interface ActivityEvent {
	id: string
	kind: "send" | "receive" | "split" | "leash" | "pledge" | "arrive"
	label: string
	amount: number
	date: string
	txRef: string
}

export interface Leash {
	id: string
	holder: string
	cap: number
	spent: number
	expires: string
	purpose: string
	revoked: boolean
}

export interface PledgeRecord {
	id: string
	amount: number
	goal: string
	witness: string
	deadline: string
	status: "awaiting" | "kept" | "expired"
}

export interface SplitShare {
	handle: string
	amount: number
	settled: boolean
}

export interface SplitRecord {
	id: string
	description: string
	total: number
	created: string
	shares: SplitShare[]
}

/** Chains Rinde manages an address on. Status is the real build status. */
export interface ChainAccount {
	name: string
	status: "live" | "planned"
	address: string | null
	note: string
}

export interface SessionRecord {
	id: string
	device: string
	where: string
	lastSeen: string
	current: boolean
}

/** One bell item. Real app replaces this with a server feed. */
export interface Notification {
	id: string
	kind: "money" | "leash" | "pledge" | "system"
	title: string
	body: string
	/** Minutes ago, so the list reads the same whenever the demo is opened. */
	minutesAgo: number
	read: boolean
	to: string | null
}

/** A row on the wallet asset list. */
export interface Asset {
	symbol: string
	name: string
	/** File under /img/coin, or null for a letter chip. */
	logo: string | null
	units: number
	/** Price in dollars per unit. */
	price: number
	/** Move over the last day, as a fraction. */
	change: number
	note: string
	kind: "cash" | "earn" | "fee"
}

export interface Goal {
	id: string
	name: string
	target: number
	saved: number
}

export interface AgentPass {
	id: string
	app: string
	scope: string
	cap: number
	spent: number
	created: string
}

export interface AccessToken {
	id: string
	label: string
	created: string
	lastUsed: string
}

interface AccountState {
	step: OnboardingStep
	/** False until we know who you are, so guards do not redirect early. */
	hydrated: boolean
	/**
	 * True when the API answered at boot.
	 *
	 * False means the app is running on its own demo data because no server
	 * was there. The screens say so out loud; a silent fallback would be a
	 * lie about what you are looking at.
	 */
	online: boolean
	authMethod: AuthMethod | null
	/** The address the account was opened with. Empty before sign up. */
	email: string
	handle: string
	pinSet: boolean
	balance: number
	benjiAmount: number
	isYielding: boolean
	activity: ActivityEvent[]
	leashes: Leash[]
	pledges: PledgeRecord[]
	splits: SplitRecord[]
	chains: ChainAccount[]
	sessions: SessionRecord[]
	notifications: Notification[]
	unread: number
	assets: Asset[]
	goals: Goal[]
	agentPasses: AgentPass[]
	accessTokens: AccessToken[]
	/** First name, for the greeting. Falls back to the handle. */
	name: string
	hideAmounts: boolean
	roundUp: boolean
	displayCurrency: string
	earnApy: number
	earnedToDate: number
	/**
	 * The real fund behind the balance, or null when there is none to read.
	 *
	 * The Earn screen reads this to name the fund, show Rinde's spread, and
	 * say plainly when what is behind the balance is a testnet stand-in rather
	 * than Franklin Templeton's fund.
	 */
	fundInfo: FundFromServer | null
	/**
	 * What is owed against the position, when the venue can lend at all.
	 *
	 * Null before the first read. `available: false` afterwards means the
	 * venue holds a balance and has no lending market behind it, which is
	 * most of them.
	 */
	loan: LoanFromServer | null
	/** Draws against the position rather than selling it. */
	borrowAgainst: (amount: number, pin?: string) => Promise<string | null>
	/** Pays a loan back. */
	repayLoan: (amount: number, pin?: string) => Promise<string | null>
	/** Null on success, otherwise the sentence to show under the form. */
	signUp: (
		method: AuthMethod,
		email?: string,
		password?: string,
	) => Promise<string | null>
	/** Null on success, otherwise the sentence to show under the form. */
	logIn: (email: string, password?: string) => Promise<string | null>
	signOut: () => Promise<void>
	claimHandle: (handle: string) => Promise<HandleClaim>
	/** Where the Google button goes. Null when there is no server to go to. */
	googleSignInUrl: string | null
	/** Null on success, otherwise the sentence to show under the form. */
	setPin: (pin: string) => Promise<string | null>
	finishOnboarding: () => void
	/**
	 * Pays a handle.
	 *
	 * Online this is the real thing: the handle is resolved to an address,
	 * the PIN buys a grant hashed against that address and that amount, and
	 * the server signs one Stellar payment. The reference that comes back is
	 * the transaction hash, not a number this file made up. Anything the
	 * payment had to take out of the fund comes back with it, because the
	 * screen says that is what will happen and ought to be able to prove it.
	 *
	 * Offline it moves the demo numbers, as every other screen does.
	 */
	sendMoney: (
		to: string,
		amount: number,
		note: string,
		pin?: string,
		asset?: AssetCode,
	) => Promise<SendResult>
	createLeash: (input: Omit<Leash, "id" | "spent" | "revoked">) => void
	revokeLeash: (id: string) => void
	createPledge: (input: Omit<PledgeRecord, "id" | "status">) => void
	createSplit: (
		description: string,
		total: number,
		handles: string[],
	) => void
	settleShare: (splitId: string, handle: string) => void
	cashOut: (amount: number, destination: string) => string
	/** Outbound to an address on a chain. UX.md section 8. */
	sendOut: (chain: string, address: string, amount: number) => string
	/** Null on success, otherwise the sentence to show under the form. */
	earnMore: (amount: number, pin?: string) => Promise<string | null>
	/** Null on success, otherwise the sentence to show under the form. */
	moveToBalance: (amount: number, pin?: string) => Promise<string | null>
	/**
	 * How much cash to keep out of the fund, and the smallest amount to move.
	 *
	 * Step 5 picked both. They are the person's now, with step 5's values as
	 * the defaults. Null on success, otherwise the sentence to show.
	 */
	saveFundSettings: (float: number, minimum: number) => Promise<string | null>
	resetFundSettings: () => Promise<string | null>
	createGoal: (name: string, target: number) => void
	addToGoal: (id: string, amount: number) => void
	setName: (name: string) => void
	toggleHideAmounts: () => void
	toggleRoundUp: () => void
	setDisplayCurrency: (code: string) => void
	markAllRead: () => void
	markRead: (id: string) => void
	revokePass: (id: string) => void
	createToken: (label: string) => void
	revokeToken: (id: string) => void
	resetDemo: () => void
}

/** What a payment came back with. */
export type SendResult =
	| {
			ok: true
			/** The Stellar transaction hash, or a demo reference when offline. */
			reference: string
			/** What the payment redeemed from the fund, when it had to. */
			redeemed: string | null
			/** False when this was the offline demo rather than a real payment. */
			real: boolean
	  }
	| { ok: false; message: string }

/** What claiming a handle came back with. */
export type HandleClaim =
	| { ok: true; handle: string }
	| { ok: false; message: string; suggestions: string[] }

/** One sentence from whatever the API threw. */
function messageFor(error: unknown) {
	if (error instanceof ApiUnreachable) {
		return "Cannot reach the server. Check it is running."
	}
	if (error instanceof ApiError) return error.message
	return "Something went wrong. Try again."
}

const AccountContext = createContext<AccountState | null>(null)

const DEMO_ACTIVITY: ActivityEvent[] = [
	{
		id: "demo-1",
		kind: "arrive",
		label: "Arrived from Solana",
		amount: 250,
		date: "2026-12-10",
		txRef: "4cab39a0…9b75c9",
	},
	{
		id: "demo-2",
		kind: "send",
		label: "Sent to @jules",
		amount: -42.5,
		date: "2026-12-11",
		txRef: "cb4bf27b…fda9fa1",
	},
	{
		id: "demo-3",
		kind: "split",
		label: "Split, dinner with friends",
		amount: -18,
		date: "2026-12-12",
		txRef: "1eecff8a…85fe437",
	},
]

const DEMO_LEASHES: Leash[] = [
	{
		id: "leash-1",
		holder: "@corner-store",
		cap: 50,
		spent: 18.4,
		expires: "2027-01-31",
		purpose: "Groceries",
		revoked: false,
	},
]

const DEMO_PLEDGES: PledgeRecord[] = [
	{
		id: "pledge-1",
		amount: 60,
		goal: "Finish the Stellar course",
		witness: "@jules",
		deadline: "2027-01-15",
		status: "awaiting",
	},
]

const DEMO_SPLITS: SplitRecord[] = [
	{
		id: "split-1",
		description: "Dinner with friends",
		total: 54,
		created: "2026-12-12",
		shares: [
			{ handle: "@jules", amount: 18, settled: true },
			{ handle: "@ade", amount: 18, settled: false },
			{ handle: "@mira", amount: 18, settled: false },
		],
	},
]

/* Addresses are testnet and belong to this prototype. Only Stellar is real
   today, and the rest say so rather than showing an address that does not
   exist yet. */
const CHAINS: ChainAccount[] = [
	{
		name: "Stellar",
		status: "live",
		address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H",
		note: "Home chain. Your balance settles here.",
	},
	{
		name: "Solana",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
	{
		name: "Ethereum",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
	{
		name: "Base",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
	{
		name: "Robinhood Chain",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
	{
		name: "Arbitrum",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
	{
		name: "Polygon",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
	{
		name: "Avalanche",
		status: "planned",
		address: null,
		note: "Receive only, once the adapter ships.",
	},
]

const SESSIONS: SessionRecord[] = [
	{
		id: "s-1",
		device: "This browser",
		where: "Testnet build",
		lastSeen: "Now",
		current: true,
	},
]

/* Demo figures. The rate below is indicative only: BENJI is a money market
   fund, so the real rate moves with short term interest rates and is
   published by the fund, not by Rinde. Every screen that shows it says so. */
const EARN_APY = 0.041
const EARNED_TO_DATE = 4.18

const DEMO_NOTIFICATIONS: Notification[] = [
	{
		id: "n-1",
		kind: "money",
		title: "Money arrived",
		body: "250.00 from Solana landed and started earning.",
		minutesAgo: 14,
		read: false,
		to: "/wallet",
	},
	{
		id: "n-2",
		kind: "leash",
		title: "Leash spent",
		body: "@corner-store used 18.40 of a 50.00 cap.",
		minutesAgo: 96,
		read: false,
		to: "/leash",
	},
	{
		id: "n-3",
		kind: "pledge",
		title: "Pledge deadline is close",
		body: "Finish the Stellar course is due on 15 January.",
		minutesAgo: 1_320,
		read: true,
		to: "/pledge",
	},
	{
		id: "n-4",
		kind: "system",
		title: "You are on testnet",
		body: "Balances here are test funds, not real money.",
		minutesAgo: 2_880,
		read: true,
		to: "/settings",
	},
]

const DEMO_GOALS: Goal[] = []

const DEMO_PASSES: AgentPass[] = [
	{
		id: "pass-1",
		app: "Claude",
		scope: "Read balance and activity",
		cap: 0,
		spent: 0,
		created: "2026-12-08",
	},
]

const DEMO_TOKENS: AccessToken[] = []

const HEX = "0123456789abcdef"

function fakeTxRef() {
	const part = (n: number) =>
		Array.from({ length: n }, () => HEX[Math.floor(Math.random() * 16)]).join("")
	return `${part(8)}…${part(6)}`
}

function today() {
	return new Date().toISOString().slice(0, 10)
}

function nextId(prefix: string) {
	return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

export function AccountProvider({ children }: { children: ReactNode }) {
	const [step, setStep] = useState<OnboardingStep>("anonymous")
	const [authMethod, setAuthMethod] = useState<AuthMethod | null>(null)
	const [email, setEmail] = useState("")
	const [handle, setHandleValue] = useState("")
	const [pinSet, setPinSet] = useState(false)
	/**
	 * The account's real Stellar address, once the server has made it.
	 *
	 * Null offline, where there is nobody to make one. The demo address in
	 * CHAINS stands in then, and the screens say they are on demo data.
	 */
	const [stellarAddress, setStellarAddress] = useState<string | null>(null)
	/**
	 * Cash on the real Stellar account, in XLM, as Horizon reported it.
	 *
	 * Null until it has been read. Separate from the demo balance because the
	 * two must never be added together: one is a number on this machine and
	 * the other is money.
	 */
	const [chainCash, setChainCash] = useState<number | null>(null)
	const [balance, setBalance] = useState(0)
	const [benjiAmount, setBenjiAmount] = useState(0)
	/**
	 * The real productive balance, once the server has read it off Stellar.
	 *
	 * Null offline and null while it is being read. Everything derived from it
	 * falls back to the demo numbers in that case, and the offline note on the
	 * screen is already saying so.
	 */
	const [fundInfo, setFundInfo] = useState<FundFromServer | null>(null)
	const [loan, setLoan] = useState<LoanFromServer | null>(null)
	const [activity, setActivity] = useState<ActivityEvent[]>([])
	const [leashes, setLeashes] = useState<Leash[]>([])
	const [pledges, setPledges] = useState<PledgeRecord[]>([])
	const [splits, setSplits] = useState<SplitRecord[]>([])
	const [notifications, setNotifications] = useState<Notification[]>([])
	const [goals, setGoals] = useState<Goal[]>([])
	const [agentPasses, setAgentPasses] = useState<AgentPass[]>([])
	const [accessTokens, setAccessTokens] = useState<AccessToken[]>([])
	const [name, setNameValue] = useState("")
	const [hideAmounts, setHideAmounts] = useState(false)
	const [roundUp, setRoundUp] = useState(false)
	const [displayCurrency, setCurrency] = useState("USD")
	const [funded, setFunded] = useState(false)
	/** True once we know who you are, so no screen flashes the wrong state. */
	const [hydrated, setHydrated] = useState(false)
	/** True when the API answered at boot. False means demo data, said aloud. */
	const [online, setOnline] = useState(false)
	const booting = useRef(true)

	/* The demo data set. Funding puts it in place; a returning session that was
	   funded before puts it back, so the cookie survives a reload the way a
	   real one would. */
	const loadDemoData = useCallback(() => {
		setBalance(310.5)
		setBenjiAmount(310.5)
		setActivity(DEMO_ACTIVITY)
		setLeashes(DEMO_LEASHES)
		setPledges(DEMO_PLEDGES)
		setSplits(DEMO_SPLITS)
		setNotifications(DEMO_NOTIFICATIONS)
		setGoals(DEMO_GOALS)
		setAgentPasses(DEMO_PASSES)
		setAccessTokens(DEMO_TOKENS)
	}, [])

	/**
	 * Find out who you are, once, before anything renders a redirect.
	 *
	 * The session cookie is HttpOnly, so this code cannot read it. It asks the
	 * server, which reads its own session row. That is the whole change from
	 * the old localStorage stand-in: the answer now comes from somewhere a
	 * person cannot edit in their own browser.
	 *
	 * If no server answers at all, the app falls back to the local demo state
	 * and says so on screen. A silent fallback would be a lie about what you
	 * are looking at.
	 */
	useEffect(() => {
		let cancelled = false

		async function boot() {
			const up = await serverIsUp()
			if (cancelled) return

			if (!up) {
				const saved = readSession()
				if (saved) {
					setAuthMethod(saved.method)
					setEmail(saved.email)
					setHandleValue(saved.handle)
					setNameValue(saved.name)
					setPinSet(saved.pinSet)
					setFunded(saved.funded)
					setStep("accountReady")
					if (saved.funded) loadDemoData()
				}
				setOnline(false)
				setHydrated(true)
				booting.current = false
				return
			}

			setOnline(true)
			try {
				const me = await api.me()
				if (cancelled) return
				setAuthMethod(me.account.hasPassword ? "email" : "google")
				setEmail(me.account.email)
				setNameValue(me.account.name)
				setHandleValue(me.handle ?? "")
				/* The PIN is the server's to answer now. A handle without a
				   PIN means onboarding stopped halfway, and the guard sends
				   that session back to the PIN step rather than into the app. */
				const pin = await api.pinStatus().catch(() => ({ set: false }))
				if (cancelled) return
				setPinSet(pin.set)
				setStep(
					!me.handle ? "signedUp" : pin.set ? "accountReady" : "handleSet",
				)
				if (readDemoFunded()) {
					setFunded(true)
					loadDemoData()
				}
			} catch (error) {
				/* 401 is the ordinary answer for somebody who is not signed in.
				   Anything else is worth seeing in the console. */
				if (!(error instanceof ApiError) || error.status !== 401) {
					console.error("Could not read the session", error)
				}
			}
			if (cancelled) return
			setHydrated(true)
			booting.current = false
		}

		void boot()
		return () => {
			cancelled = true
		}
	}, [loadDemoData])

	/**
	 * The account's address on Stellar.
	 *
	 * Asked for once the account is through onboarding, because the call makes
	 * the key if there is not one yet and funds it on testnet. Before that
	 * there is nothing to show it on.
	 *
	 * A failure here is not fatal and is not hidden either: the address stays
	 * null, the screens keep the demo one, and the offline note is already
	 * telling the person what they are looking at.
	 */
	useEffect(() => {
		if (!online || step !== "accountReady") return
		let cancelled = false

		api.stellarAccount().then(
			(account) => {
				if (cancelled) return
				setStellarAddress(account.publicKey)
				/* Only trust a balance Horizon actually answered with. An
				   unreadable chain leaves this null, which the screens read as
				   unknown rather than as zero. */
				if (account.chainReadable) {
					const native = account.balances.find((entry) => entry.asset === "XLM")
					setChainCash(native ? Number(native.amount) : 0)
				}
			},
			(error) => {
				if (!(error instanceof ApiError) || error.status !== 401) {
					console.error("Could not read the Stellar address", error)
				}
			},
		)

		return () => {
			cancelled = true
		}
	}, [online, step])

	/**
	 * The productive balance, read for real.
	 *
	 * The sweep goes first, because CONTEXT.md decided there is no invest
	 * button: money that is sitting in cash above the float goes to work by
	 * itself, and the person finds out by seeing it already earning. It moves
	 * nothing when there is nothing idle, so calling it on arrival at the
	 * screen is safe and is what "deposit on arrival" looks like until step 6
	 * can call it the moment money actually lands.
	 *
	 * Then the position is read. A read never signs anything, so a failure
	 * here leaves the screens on demo numbers rather than on a wrong balance.
	 */
	const sweepThenRead = async () => {
		try {
			await api.sweep()
		} catch (error) {
			/* A sweep that could not run is not a reason to hide the balance. */
			if (!(error instanceof ApiError) || error.status !== 401) {
				console.error("Could not put idle cash to work", error)
			}
		}
		/* Both sides, after the sweep. The cash balance read before it is the
		   balance of a moment that has passed, and showing it beside a position
		   taken after it makes the two add up to more than the person has. */
		const [info, account, owed] = await Promise.all([
			api.fund().catch((error) => {
				if (!(error instanceof ApiError) || error.status !== 401) {
					console.error("Could not read the productive balance", error)
				}
				return null
			}),
			api.stellarAccount().catch(() => null),
			/* Quietly, because a venue that cannot lend is the normal case
			   and not worth a line in the console every time. */
			api.loan().catch(() => null),
		])
		setLoan(owed)
		if (account?.chainReadable) {
			const native = account.balances.find((entry) => entry.asset === "XLM")
			setChainCash(native ? Number(native.amount) : 0)
		}
		return info
	}

	const fundRead = useRef<Promise<FundFromServer | null> | null>(null)

	const readFund = useCallback(() => {
		/* One sweep at a time, and one answer shared by everyone waiting.
		   React mounts effects twice in development, and two sweeps racing each
		   other means the second one reads the position before the first one's
		   deposit has landed, which shows a balance of nothing for money that is
		   already earning. Sharing the promise is what stops that. */
		if (!fundRead.current) {
			fundRead.current = sweepThenRead().finally(() => {
				fundRead.current = null
			})
		}
		return fundRead.current
	}, [])

	/**
	 * One hand-made move into or out of the fund.
	 *
	 * The PIN is confirmed against this exact amount, so the grant that comes
	 * back fits nothing else. Then the position is read again, because the
	 * number on screen should be the one on the ledger and not an optimistic
	 * guess that a failed transaction would leave behind.
	 */
	/**
	 * Borrowing against the position, or paying it back.
	 *
	 * The same shape as moveFund and for the same reason: it signs, so it
	 * goes through the PIN, and both sides are read back afterwards because
	 * a loan changes what is owed and what can still be taken out.
	 */
	const moveLoan = useCallback(
		async (direction: "borrow" | "repay", amount: number, pin: string) => {
			const asked = amount.toFixed(7)
			const action = direction === "borrow" ? "fund.borrow" : "fund.repay"
			try {
				const { grant } = await api.verifyPin(pin, action, {
					amount: asked,
					asset: "XLM",
				})
				if (direction === "borrow") await api.fundBorrow(grant, asked)
				else await api.fundRepay(grant, asked)
			} catch (error) {
				if (error instanceof ApiError) return error.message
				if (error instanceof ApiUnreachable) return "Rinde cannot reach the server."
				throw error
			}
			const [owed, account] = await Promise.all([
				api.loan().catch(() => null),
				api.stellarAccount().catch(() => null),
			])
			if (owed) setLoan(owed)
			if (account?.chainReadable) {
				const native = account.balances.find((entry) => entry.asset === "XLM")
				if (native) setBalance(Number(native.amount))
			}
			return null
		},
		[],
	)

	const moveFund = useCallback(
		async (direction: "deposit" | "redeem", amount: number, pin: string) => {
			const asked = amount.toFixed(7)
			const action = direction === "deposit" ? "fund.deposit" : "fund.redeem"
			try {
				const { grant } = await api.verifyPin(pin, action, {
					amount: asked,
					asset: "XLM",
				})
				if (direction === "deposit") await api.fundDeposit(grant, asked)
				else await api.fundRedeem(grant, asked)
			} catch (error) {
				if (error instanceof ApiError) return error.message
				if (error instanceof ApiUnreachable) return "Rinde cannot reach the server."
				throw error
			}
			/* Read both sides back. Moving money changes the cash balance as
			   well as the position, and a screen showing one of them stale is
			   a screen that disagrees with itself. */
			const [position, account] = await Promise.all([
				api.fund().catch(() => null),
				api.stellarAccount().catch(() => null),
			])
			setFundInfo(position)
			if (account?.chainReadable) {
				const native = account.balances.find((entry) => entry.asset === "XLM")
				setChainCash(native ? Number(native.amount) : 0)
			}
			return null
		},
		[],
	)

	useEffect(() => {
		/* Waits for the address. The sweep needs an account to sweep into, and
		   the call above is the only thing that makes one, so running before it
		   has answered just burns a request and reads a position of nothing. */
		if (!online || step !== "accountReady" || !stellarAddress) return
		let cancelled = false

		readFund()
			.then((info) => {
				if (!cancelled && info) setFundInfo(info)
			})
			.catch((error: unknown) => {
				console.error("Could not read the productive balance", error)
			})

		/* Read alongside the position, not only after a sweep. Somebody who
		   already has a loan open sees it the moment the page loads, which is
		   the only time it matters to them. Quiet on failure, because a venue
		   with no lending market behind it is the normal case. */
		api.loan()
			.then((owed) => {
				if (!cancelled) setLoan(owed)
			})
			.catch(() => {})

		return () => {
			cancelled = true
		}
	}, [online, step, stellarAddress, readFund])

	/**
	 * What still has to be remembered in the browser.
	 *
	 * Online, that is one thing: whether the demo money was loaded. Identity
	 * comes from the server now and is not written here at all. Offline, the
	 * old local session is still the only place anything can live.
	 */
	useEffect(() => {
		if (!hydrated || booting.current) return
		if (online) {
			writeDemoFunded(funded)
			return
		}
		if (step !== "accountReady") return
		writeSession({
			method: authMethod ?? "email",
			email,
			handle,
			name: name || asName(handle),
			pinSet,
			funded,
		})
	}, [hydrated, online, step, authMethod, email, handle, name, pinSet, funded])

	const spend = useCallback(
		(amount: number, kind: ActivityEvent["kind"], label: string) => {
			const txRef = fakeTxRef()
			setBalance((b) => Math.max(0, b - amount))
			setBenjiAmount((b) => Math.max(0, b - amount))
			setActivity((list) => [
				{ id: nextId("ev"), kind, label, amount: -amount, date: today(), txRef },
				...list,
			])
			return txRef
		},
		[],
	)

	/* The wallet reads assets, not raw numbers. Cash is whatever is not
	   sitting in the fund; the fee reserve is held back from both. */
	/**
	 * What is actually earning, and what is actually spendable.
	 *
	 * Real numbers when the server answered with them, demo numbers otherwise,
	 * and never a mixture of the two. `balance` is the sum of the two parts so
	 * the home screen and the earn screen cannot disagree about the total.
	 */
	const live = online && fundInfo?.position != null && chainCash != null
	const earning = live ? Number(fundInfo!.position!.shares) : benjiAmount
	const spendable = live ? chainCash! : Math.max(0, balance - benjiAmount)
	const total = live ? earning + chainCash! : balance

	const assets = useMemo<Asset[]>(() => {
		return [
			{
				symbol: live ? "FUND" : "BENJI",
				name: live
					? "Money market fund, testnet stand-in"
					: "Franklin money market fund",
				logo: null,
				units: earning,
				price: 1,
				change: 0,
				note: "Earns while it sits. Redeemed only when you spend.",
				kind: "earn",
			},
			{
				symbol: "USDC",
				name: "Cash",
				logo: "usdc",
				units: spendable,
				price: 1,
				change: 0,
				note: "Ready to send straight away.",
				kind: "cash",
			},
			{
				symbol: "XLM",
				name: "Network fee reserve",
				logo: "xlm",
				units: total > 0 ? 2.5 : 0,
				price: 0.11,
				change: 0,
				note: "Held back for Stellar fees. Not part of your balance.",
				kind: "fee",
			},
		]
	}, [earning, live, spendable, total])

	const displayName = name || asName(handle)

	const value = useMemo<AccountState>(
		() => ({
			step,
			hydrated,
			online,
			authMethod,
			email,
			handle,
			pinSet,
			balance: total,
			benjiAmount: earning,
			isYielding: earning > 0,
			activity,
			leashes,
			pledges,
			splits,
			/* One list, with the real address dropped into the Stellar row when
			   there is one. Everything that shows an address reads this, so
			   there is no second place to keep in step. */
			chains: stellarAddress
				? CHAINS.map((chain) =>
						chain.name === "Stellar" ? { ...chain, address: stellarAddress } : chain,
					)
				: CHAINS,
			sessions: SESSIONS,
			notifications,
			unread: notifications.filter((n) => !n.read).length,
			assets,
			goals,
			agentPasses,
			accessTokens,
			name: displayName,
			hideAmounts,
			roundUp,
			displayCurrency,
			/* The rate the person earns, after Rinde's cut, straight off the
			   contract. The demo number is only for the offline walkthrough. */
			earnApy: fundInfo?.position
				? fundInfo.position.netBps / 10_000
				: EARN_APY,
			earnedToDate: live
				? Number(fundInfo!.position!.pending)
				: earning > 0
					? EARNED_TO_DATE
					: 0,
			fundInfo,
			loan,
			borrowAgainst: async (amount: number, pin?: string) => {
				if (!online) return "There is no server here to borrow from."
				if (!pin) return "Confirm with your PIN."
				return moveLoan("borrow", amount, pin)
			},
			repayLoan: async (amount: number, pin?: string) => {
				if (!online) return "There is no server here to pay back to."
				if (!pin) return "Confirm with your PIN."
				return moveLoan("repay", amount, pin)
			},
			/**
			 * Opens the account.
			 *
			 * Online this is the real POST, and the session cookie comes back
			 * in the response. Offline it is the old local stand-in, which is
			 * the only thing a browser on its own can do.
			 */
			signUp: async (method, address, password) => {
				if (online && method === "email") {
					if (!address || !password) return "Fill in both fields."
					try {
						const { account } = await api.signUp(address, password)
						setAuthMethod("email")
						setEmail(account.email)
						setNameValue(account.name)
						setHandleValue("")
						setPinSet(false)
						setFunded(false)
						setStep("signedUp")
						return null
					} catch (error) {
						return messageFor(error)
					}
				}
				setAuthMethod(method)
				setEmail(address ?? "")
				setPinSet(false)
				setFunded(false)
				setStep("signedUp")
				return null
			},
			/**
			 * Signs a returning person in.
			 *
			 * Online the server checks the password and issues the cookie, and
			 * a wrong password and an unknown address give the same answer on
			 * purpose. Offline this browser can only recognise accounts it
			 * opened itself, which it says plainly.
			 */
			logIn: async (address, password) => {
				if (online) {
					if (!password) return "Enter your password."
					try {
						const { account } = await api.logIn(address, password)
						const me = await api.me()
						setAuthMethod(account.hasPassword ? "email" : "google")
						setEmail(account.email)
						setNameValue(account.name)
						setHandleValue(me.handle ?? "")
						const pin = await api.pinStatus().catch(() => ({ set: false }))
						setPinSet(pin.set)
						setStep(
							!me.handle ? "signedUp" : pin.set ? "accountReady" : "handleSet",
						)
						if (readDemoFunded()) {
							setFunded(true)
							loadDemoData()
						}
						return null
					} catch (error) {
						return messageFor(error)
					}
				}

				const known = findKnownAccount(address)
				if (!known) {
					return "No account here with that address yet."
				}
				setAuthMethod(known.method)
				setEmail(known.email)
				setHandleValue(known.handle)
				setNameValue(known.name)
				setPinSet(true)
				setFunded(true)
				setStep("accountReady")
				loadDemoData()
				writeSession({
					method: known.method,
					email: known.email,
					handle: known.handle,
					name: known.name,
					pinSet: true,
					funded: true,
				})
				return null
			},
			googleSignInUrl: online ? api.googleUrl("/home") : null,
			signOut: async () => {
				if (online) {
					/* The cookie is the server's to clear. If the call fails we
					   still drop the local state, because a person who pressed
					   sign out should not be left looking at their balance. */
					try {
						await api.logOut()
					} catch (error) {
						console.error("Sign out did not reach the server", error)
					}
				}
				clearSession()
				setStep("anonymous")
				setAuthMethod(null)
				setEmail("")
				setHandleValue("")
				setPinSet(false)
				setFunded(false)
				setBalance(0)
				setBenjiAmount(0)
				setActivity([])
				setLeashes([])
				setPledges([])
				setSplits([])
				setNotifications([])
				setGoals([])
				setAgentPasses([])
				setAccessTokens([])
				setNameValue("")
			},
			/**
			 * Takes the handle.
			 *
			 * Online the unique index on the server decides, so two people
			 * racing for one free name both get an answer and only one gets
			 * the name. Offline the browser registry stands in, which is
			 * scarcity for as long as this browser lives and no longer.
			 */
			claimHandle: async (newHandle): Promise<HandleClaim> => {
				if (online) {
					try {
						const { handle: claimed } = await api.claimHandle(newHandle)
						setHandleValue(claimed)
						setStep("handleSet")
						return { ok: true, handle: claimed }
					} catch (error) {
						if (error instanceof ApiError) {
							const body = error.body as
								| { message?: string; suggestions?: string[] }
								| null
							return {
								ok: false,
								message: body?.message ?? error.message,
								suggestions: body?.suggestions ?? [],
							}
						}
						return { ok: false, message: messageFor(error), suggestions: [] }
					}
				}
				claimHandleLocally(newHandle)
				setHandleValue(newHandle)
				setStep("handleSet")
				return { ok: true, handle: newHandle }
			},
			/**
			 * Sets the PIN.
			 *
			 * On the server, hashed, where it belongs. The browser never keeps
			 * it: what comes back is only whether it was accepted, and the
			 * reason when it was not.
			 */
			setPin: async (pin: string) => {
				if (online) {
					try {
						await api.setPin(pin)
					} catch (error) {
						return messageFor(error)
					}
				}
				setPinSet(true)
				setStep("pinSet")
				return null
			},
			finishOnboarding: () => {
				setStep("accountReady")
			},
			sendMoney: async (to, amount, note, pin, asset = "XLM") => {
				const label = note ? `Sent to ${to}, ${note}` : `Sent to ${to}`
				if (!online) {
					return {
						ok: true,
						reference: spend(amount, "send", label),
						redeemed: null,
						real: false,
					}
				}
				if (!pin) return { ok: false, message: "Confirm with your PIN." }

				const asked = amount.toFixed(7)
				let paid: Awaited<ReturnType<typeof api.pay>>
				let destination: string
				try {
					/* Resolved here, before the PIN, because the grant is hashed
					   against the address rather than the handle. A handle that
					   changes hands between the two fails the hash instead of
					   paying somebody else. */
					const who = await api.person(to.trim().replace(/^@/, ""))
					destination = who.address.toUpperCase()
					const { grant } = await api.verifyPin(pin, "stellar.payment", {
						destination,
						amount: asked,
						asset,
						/* The payment carries no memo, so the grant must not
						   either, or the two hashes disagree. */
						memo: "",
					})
					paid = await api.pay(grant, destination, asked, asset)
				} catch (error) {
					return { ok: false, message: messageFor(error) }
				}

				/* Read both sides back. A payment changes the cash balance and,
				   when it had to redeem, the position as well. */
				const [position, account] = await Promise.all([
					api.fund().catch(() => null),
					api.stellarAccount().catch(() => null),
				])
				if (position) setFundInfo(position)
				if (account?.chainReadable) {
					const native = account.balances.find((entry) => entry.asset === "XLM")
					setChainCash(native ? Number(native.amount) : 0)
				}
				setActivity((list) => [
					{
						id: nextId("ev"),
						kind: "send",
						label,
						amount: -amount,
						date: today(),
						txRef: paid.hash,
					},
					...list,
				])
				return {
					ok: true,
					reference: paid.hash,
					redeemed: paid.redeemed,
					real: true,
				}
			},
			createLeash: (input) => {
				setLeashes((list) => [
					{ ...input, id: nextId("leash"), spent: 0, revoked: false },
					...list,
				])
			},
			revokeLeash: (id) => {
				setLeashes((list) =>
					list.map((l) => (l.id === id ? { ...l, revoked: true } : l)),
				)
			},
			createPledge: (input) => {
				setPledges((list) => [
					{ ...input, id: nextId("pledge"), status: "awaiting" },
					...list,
				])
				spend(input.amount, "pledge", `Pledged, ${input.goal}`)
			},
			createSplit: (description, total, handles) => {
				const each = Math.round((total / handles.length) * 100) / 100
				setSplits((list) => [
					{
						id: nextId("split"),
						description,
						total,
						created: today(),
						shares: handles.map((h) => ({
							handle: h,
							amount: each,
							settled: false,
						})),
					},
					...list,
				])
			},
			settleShare: (splitId, who) => {
				setSplits((list) =>
					list.map((s) =>
						s.id === splitId
							? {
									...s,
									shares: s.shares.map((sh) =>
										sh.handle === who ? { ...sh, settled: true } : sh,
									),
								}
							: s,
					),
				)
			},
			cashOut: (amount, destination) =>
				spend(amount, "send", `Cashed out to ${destination}`),
			sendOut: (chain, address, amount) =>
				spend(
					amount,
					"send",
					`Sent out to ${chain}, ${address.slice(0, 4)}…${address.slice(-4)}`,
				),
			/**
			 * Moving money into the fund by hand.
			 *
			 * Offline this is the demo number moving. Online it is a real
			 * deposit, and because it signs, it goes through the PIN the same
			 * way a payment does: confirm, get a grant for this exact amount,
			 * spend the grant. Most money never comes through here at all; the
			 * sweep already put it to work.
			 */
			earnMore: async (amount, pin) => {
				if (!online) {
					setBenjiAmount((b) => Math.min(balance, b + amount))
					return null
				}
				if (!pin) return "Confirm with your PIN."
				return moveFund("deposit", amount, pin)
			},
			moveToBalance: async (amount, pin) => {
				if (!online) {
					setBenjiAmount((b) => Math.max(0, b - amount))
					return null
				}
				if (!pin) return "Confirm with your PIN."
				return moveFund("redeem", amount, pin)
			},
			saveFundSettings: async (float, minimum) => {
				if (!online) return "There is no server here to save that to."
				try {
					const { settings } = await api.setFundSettings(float, minimum)
					setFundInfo((info) => (info ? { ...info, settings, ...settings } : info))
					return null
				} catch (error) {
					return error instanceof ApiError
						? error.message
						: "Could not save that just now."
				}
			},
			resetFundSettings: async () => {
				if (!online) return "There is no server here to save that to."
				try {
					const { settings } = await api.resetFundSettings()
					setFundInfo((info) => (info ? { ...info, settings, ...settings } : info))
					return null
				} catch (error) {
					return error instanceof ApiError
						? error.message
						: "Could not save that just now."
				}
			},
			createGoal: (name, target) => {
				setGoals((list) => [
					{ id: nextId("goal"), name, target, saved: 0 },
					...list,
				])
			},
			addToGoal: (id, amount) => {
				setGoals((list) =>
					list.map((g) =>
						g.id === id
							? { ...g, saved: Math.min(g.target, g.saved + amount) }
							: g,
					),
				)
			},
			setName: (next) => setNameValue(next),
			toggleHideAmounts: () => setHideAmounts((v) => !v),
			toggleRoundUp: () => setRoundUp((v) => !v),
			setDisplayCurrency: (code) => setCurrency(code),
			markAllRead: () =>
				setNotifications((list) => list.map((n) => ({ ...n, read: true }))),
			markRead: (id) =>
				setNotifications((list) =>
					list.map((n) => (n.id === id ? { ...n, read: true } : n)),
				),
			revokePass: (id) =>
				setAgentPasses((list) => list.filter((pass) => pass.id !== id)),
			createToken: (label) =>
				setAccessTokens((list) => [
					{
						id: nextId("tok"),
						label,
						created: today(),
						lastUsed: "Never",
					},
					...list,
				]),
			revokeToken: (id) =>
				setAccessTokens((list) => list.filter((t) => t.id !== id)),
			resetDemo: () => {
				forgetEverything()
				setStep("anonymous")
				setAuthMethod(null)
				setEmail("")
				setFunded(false)
				setHandleValue("")
				setPinSet(false)
				setBalance(0)
				setBenjiAmount(0)
				setActivity([])
				setLeashes([])
				setPledges([])
				setSplits([])
				setNotifications([])
				setGoals([])
				setAgentPasses([])
				setAccessTokens([])
				setNameValue("")
				setHideAmounts(false)
				setRoundUp(false)
				setCurrency("USD")
			},
		}),
		[
			step,
			hydrated,
			online,
			authMethod,
			email,
			handle,
			pinSet,
			stellarAddress,
			balance,
			benjiAmount,
			fundInfo,
			loan,
			moveLoan,
			live,
			earning,
			total,
			moveFund,
			activity,
			leashes,
			pledges,
			splits,
			spend,
			assets,
			notifications,
			goals,
			agentPasses,
			accessTokens,
			name,
			displayName,
			funded,
			loadDemoData,
			hideAmounts,
			roundUp,
			displayCurrency,
		],
	)

	return (
		<AccountContext.Provider value={value}>
			{children}
		</AccountContext.Provider>
	)
}

export function useAccount() {
	const ctx = useContext(AccountContext)
	if (!ctx) {
		throw new Error("useAccount must be used within AccountProvider")
	}
	return ctx
}
