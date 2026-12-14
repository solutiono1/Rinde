import { createContext, useCallback, useContext, useMemo, useState } from "react"
import type { ReactNode } from "react"

/**
 * Client-side-only mock account state for the UX flow prototype.
 *
 * No backend exists yet. This is the frontend flow/UX-design pass from
 * UX.md, built before Wallet Core and the real auth/session layer. Every
 * field here gets replaced by real API calls once SECURITY.md §5 (auth)
 * and §2.3 (PIN/biometric gate) are actually implemented. Resets on reload
 * on purpose: there is nothing real to persist yet.
 */

export type AuthMethod = "google" | "email"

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

interface MockAccountState {
	step: OnboardingStep
	authMethod: AuthMethod | null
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
	signUp: (method: AuthMethod) => void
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
	const [handle, setHandleValue] = useState("")
	const [pinSet, setPinSet] = useState(false)
	const [balance, setBalance] = useState(0)
	const [benjiAmount, setBenjiAmount] = useState(0)
	const [activity, setActivity] = useState<ActivityEvent[]>([])
	const [leashes, setLeashes] = useState<Leash[]>([])
	const [pledges, setPledges] = useState<PledgeRecord[]>([])
	const [splits, setSplits] = useState<SplitRecord[]>([])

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

	const value = useMemo<MockAccountState>(
		() => ({
			step,
			authMethod,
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
			signUp: (method) => {
				setAuthMethod(method)
				setStep("signedUp")
			},
			claimHandle: (newHandle) => {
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
				setBalance(310.5)
				setBenjiAmount(310.5)
				setActivity(DEMO_ACTIVITY)
				setLeashes(DEMO_LEASHES)
				setPledges(DEMO_PLEDGES)
				setSplits(DEMO_SPLITS)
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
			resetDemo: () => {
				setStep("anonymous")
				setAuthMethod(null)
				setHandleValue("")
				setPinSet(false)
				setBalance(0)
				setBenjiAmount(0)
				setActivity([])
				setLeashes([])
				setPledges([])
				setSplits([])
			},
		}),
		[
			step,
			authMethod,
			handle,
			pinSet,
			balance,
			benjiAmount,
			activity,
			leashes,
			pledges,
			splits,
			spend,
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
