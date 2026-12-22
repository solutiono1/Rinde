import { createContext, useContext, useMemo, useState } from "react"
import type { ReactNode } from "react"

/**
 * Client-side-only mock account state for the UX flow prototype.
 *
 * No backend exists yet — this is the frontend flow/UX-design pass from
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

interface MockAccountState {
	step: OnboardingStep
	authMethod: AuthMethod | null
	handle: string
	pinSet: boolean
	balance: number
	benjiAmount: number
	isYielding: boolean
	activity: ActivityEvent[]
	signUp: (method: AuthMethod) => void
	claimHandle: (handle: string) => void
	setPin: () => void
	finishOnboarding: () => void
	simulateFunding: () => void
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
		label: "Split — Dinner with friends",
		amount: -18,
		date: "2026-12-12",
		txRef: "1eecff8a…85fe437",
	},
]

export function MockAccountProvider({ children }: { children: ReactNode }) {
	const [step, setStep] = useState<OnboardingStep>("anonymous")
	const [authMethod, setAuthMethod] = useState<AuthMethod | null>(null)
	const [handle, setHandleValue] = useState("")
	const [pinSet, setPinSet] = useState(false)
	const [balance, setBalance] = useState(0)
	const [benjiAmount, setBenjiAmount] = useState(0)
	const [activity, setActivity] = useState<ActivityEvent[]>([])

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
			},
			resetDemo: () => {
				setStep("anonymous")
				setAuthMethod(null)
				setHandleValue("")
				setPinSet(false)
				setBalance(0)
				setBenjiAmount(0)
				setActivity([])
			},
		}),
		[step, authMethod, handle, pinSet, balance, benjiAmount, activity],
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
