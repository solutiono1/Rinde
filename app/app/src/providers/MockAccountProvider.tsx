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
import {
	clearSession,
	findKnownAccount,
	forgetEverything,
	readSession,
	writeSession,
} from "../lib/session"

/**
 * Client-side-only mock account state for the UX flow prototype.
 *
 * No backend exists yet. This is the frontend flow/UX-design pass from
 * UX.md, built before Wallet Core and the real auth/session layer. Every
 * field here gets replaced by real API calls once SECURITY.md §5 (auth)
 * and §2.3 (PIN/biometric gate) are actually implemented. Resets on reload
 * on purpose: there is nothing real to persist yet.
 */

export type { AuthMethod } from "../lib/session"
import type { AuthMethod } from "../lib/session"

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

interface MockAccountState {
	step: OnboardingStep
	/** False until the cookie has been read, so guards do not redirect early. */
	hydrated: boolean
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
	signUp: (method: AuthMethod, email?: string) => void
	/** Returning user. False when this browser has never seen that address. */
	logIn: (email: string) => boolean
	signOut: () => void
	claimHandle: (handle: string) => void
	setPin: () => void
	finishOnboarding: () => void
	simulateFunding: () => void
	sendMoney: (to: string, amount: number, note: string) => string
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
	earnMore: (amount: number) => void
	moveToBalance: (amount: number) => void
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

const MockAccountContext = createContext<MockAccountState | null>(null)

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

export function MockAccountProvider({ children }: { children: ReactNode }) {
	const [step, setStep] = useState<OnboardingStep>("anonymous")
	const [authMethod, setAuthMethod] = useState<AuthMethod | null>(null)
	const [email, setEmail] = useState("")
	const [handle, setHandleValue] = useState("")
	const [pinSet, setPinSet] = useState(false)
	const [balance, setBalance] = useState(0)
	const [benjiAmount, setBenjiAmount] = useState(0)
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
	/** True once the first render has read the cookie, so we never flash. */
	const [hydrated, setHydrated] = useState(false)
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

	/* Read the cookie once, before anything renders a redirect. Real version
	   is a /me call against the HttpOnly cookie (SECURITY.md section 5). */
	useEffect(() => {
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
		setHydrated(true)
		booting.current = false
	}, [loadDemoData])

	/* Write it back on every change that the server would persist. Skipped
	   while the first read is still in flight, so boot cannot overwrite. */
	useEffect(() => {
		if (!hydrated || booting.current) return
		if (step !== "accountReady") return
		writeSession({
			method: authMethod ?? "email",
			email,
			handle,
			name: name || (handle ? handle[0].toUpperCase() + handle.slice(1) : ""),
			pinSet,
			funded,
		})
	}, [hydrated, step, authMethod, email, handle, name, pinSet, funded])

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
	const assets = useMemo<Asset[]>(() => {
		const cash = Math.max(0, Math.round((balance - benjiAmount) * 100) / 100)
		return [
			{
				symbol: "BENJI",
				name: "Franklin money market fund",
				logo: null,
				units: benjiAmount,
				price: 1,
				change: 0,
				note: "Earns while it sits. Redeemed only when you spend.",
				kind: "earn",
			},
			{
				symbol: "USDC",
				name: "Cash",
				logo: "usdc",
				units: cash,
				price: 1,
				change: 0,
				note: "Ready to send straight away.",
				kind: "cash",
			},
			{
				symbol: "XLM",
				name: "Network fee reserve",
				logo: "xlm",
				units: balance > 0 ? 2.5 : 0,
				price: 0.11,
				change: 0,
				note: "Held back for Stellar fees. Not part of your balance.",
				kind: "fee",
			},
		]
	}, [balance, benjiAmount])

	const displayName =
		name || (handle ? handle[0].toUpperCase() + handle.slice(1) : "")

	const value = useMemo<MockAccountState>(
		() => ({
			step,
			hydrated,
			authMethod,
			email,
			handle,
			pinSet,
			balance,
			benjiAmount,
			isYielding: benjiAmount > 0,
			activity,
			leashes,
			pledges,
			splits,
			chains: CHAINS,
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
			earnApy: EARN_APY,
			earnedToDate: benjiAmount > 0 ? EARNED_TO_DATE : 0,
			signUp: (method, address) => {
				setAuthMethod(method)
				setEmail(address ?? "")
				setPinSet(false)
				setFunded(false)
				setStep("signedUp")
			},
			/* Log in only recognises accounts this browser has opened, because
			   there is no account server yet. The real one checks the password
			   or the Google token and then issues the cookie. */
			logIn: (address) => {
				const known = findKnownAccount(address)
				if (!known) return false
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
				return true
			},
			signOut: () => {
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
			claimHandle: (newHandle) => {
				/* A handle is unique across the whole of Rinde, so claiming it
				   has to take it off the board for everybody else. The real
				   version is a unique index on the server; this writes it into
				   the browser registry so the scarcity is at least honest for
				   as long as this browser lives. */
				claimHandleLocally(newHandle)
				setHandleValue(newHandle)
				setStep("handleSet")
			},
			setPin: () => {
				setPinSet(true)
				setStep("pinSet")
			},
			finishOnboarding: () => {
				setStep("accountReady")
			},
			simulateFunding: () => {
				setFunded(true)
				loadDemoData()
			},
			sendMoney: (to, amount, note) =>
				spend(amount, "send", note ? `Sent to ${to}, ${note}` : `Sent to ${to}`),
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
			earnMore: (amount) => {
				setBenjiAmount((b) => Math.min(balance, b + amount))
			},
			moveToBalance: (amount) => {
				setBenjiAmount((b) => Math.max(0, b - amount))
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
			authMethod,
			email,
			handle,
			pinSet,
			balance,
			benjiAmount,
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
		<MockAccountContext.Provider value={value}>
			{children}
		</MockAccountContext.Provider>
	)
}

export function useMockAccount() {
	const ctx = useContext(MockAccountContext)
	if (!ctx) {
		throw new Error("useMockAccount must be used within MockAccountProvider")
	}
	return ctx
}
