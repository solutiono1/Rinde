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
import { ApiError, ApiUnreachable, api } from "../lib/api"
import type {
	ActivityRow,
	AssetCode,
	FundFromServer,
	LoanFromServer,
	StellarAccountFromServer,
} from "../lib/api"

/**
 * One account's state, all of it read from the server.
 *
 * Nothing here is made up. A number that has not been read yet is null and
 * the screens show that they are reading it. A server that cannot be reached
 * is said to be unreachable, with a way to try again, because a person who
 * cannot see their balance and a person who has none are not the same person.
 *
 * Every amount is in the asset it is really held in. There is no price feed,
 * so nothing here turns XLM into dollars.
 */

export type AuthMethod = "google" | "email"

export type OnboardingStep =
	| "anonymous"
	| "signedUp"
	| "handleSet"
	| "pinSet"
	| "accountReady"

/**
 * Where the balance stands.
 *
 * `unreadable` means the ledger or the venue did not answer. It is never
 * shown as zero.
 */
export type MoneyState = "loading" | "ready" | "unreadable"

interface AccountState {
	step: OnboardingStep
	/** False until the server has said who you are. */
	hydrated: boolean
	/** True when it could not be asked at all. */
	unreachable: boolean
	/** Asks again, after the server could not be reached. */
	retry: () => void

	authMethod: AuthMethod | null
	/** The currency chosen on the account, or null if never chosen. */
	savedCurrency: string | null
	email: string
	handle: string
	/** What to call them. Falls back to the handle. */
	name: string
	pinSet: boolean
	/** The account's own Stellar address. Null until the server has made it. */
	address: string | null

	money: MoneyState
	/** Cash and earning together, in XLM. */
	balance: number
	/** What is in the venue, in XLM. */
	earning: number
	/** What is on the account itself, in XLM. */
	cash: number
	/** USDC on the account. */
	usdc: number
	/** The yearly rate, after Rinde's cut, as a fraction. Null until read. */
	rate: number | null
	/** Interest not yet written into the position, when the venue reports it. */
	pending: number
	/** Worth now less what went in. Null while we have nothing to compare to. */
	earned: number | null
	fundInfo: FundFromServer | null
	loan: LoanFromServer | null
	/** Null until read. An empty list means nothing has happened. */
	activity: ActivityRow[] | null
	/** Reads everything again. */
	refresh: () => Promise<void>

	hideAmounts: boolean
	toggleHideAmounts: () => void

	/** Null on success, otherwise the sentence to show under the form. */
	signUp: (email: string, password: string) => Promise<string | null>
	logIn: (email: string, password: string) => Promise<string | null>
	signOut: () => Promise<void>
	/** Forgets the account in this tab, once the server no longer has it. */
	forget: () => void
	claimHandle: (handle: string) => Promise<HandleClaim>
	/** False when this server has no Google sign in to offer. */
	googleReady: boolean
	setPin: (pin: string) => Promise<string | null>
	/** Makes the Stellar account. The last step of signing up. */
	openAccount: () => Promise<string | null>
	saveName: (name: string) => Promise<string | null>

	/** Pays a handle or a Stellar address. */
	sendMoney: (input: {
		to: string
		amount: number
		asset: AssetCode
		pin: string
		memo?: string
	}) => Promise<SendResult>
	earnMore: (amount: number, pin: string) => Promise<string | null>
	moveToBalance: (amount: number, pin: string) => Promise<string | null>
	borrowAgainst: (amount: number, pin: string) => Promise<string | null>
	repayLoan: (amount: number | "all", pin: string) => Promise<string | null>
	saveFundSettings: (float: number, minimum: number) => Promise<string | null>
	resetFundSettings: () => Promise<string | null>
}

/** What a payment came back with. */
export type SendResult =
	| {
			state: "sent"
			/** The Stellar transaction hash. */
			hash: string
			/** What it took out of the earning balance, in XLM. */
			redeemed: string | null
			/** What it borrowed, in USDC. */
			borrowed: string | null
	  }
	| { state: "refused"; message: string }
	/** It may have gone. The screen must not offer to send it again. */
	| { state: "unconfirmed"; message: string; hash: string | null }

export type HandleClaim =
	| { ok: true; handle: string }
	| { ok: false; message: string; suggestions: string[] }

export const UNREACHABLE = "Rinde cannot be reached right now. Try again in a moment."

/** One sentence from whatever the API threw. */
export function messageFor(error: unknown) {
	if (error instanceof ApiUnreachable) return UNREACHABLE
	if (error instanceof ApiError) return error.message
	console.error(error)
	return "Something went wrong. Try again."
}

/**
 * The reply never came, so nobody here knows whether it happened.
 *
 * Only true of a request that moves money. For everything else, trying again
 * is safe and the ordinary message is the right one.
 */
function lostReply(error: unknown) {
	return (
		error instanceof ApiUnreachable || (error instanceof ApiError && error.status >= 500)
	)
}

const LOST = "The connection dropped while this was being sent, so it may have gone through."

function amountOf(account: StellarAccountFromServer, asset: string) {
	return Number(account.balances.find((entry) => entry.asset === asset)?.amount ?? 0)
}

const AccountContext = createContext<AccountState | null>(null)

export function AccountProvider({ children }: { children: ReactNode }) {
	const [step, setStep] = useState<OnboardingStep>("anonymous")
	const [hydrated, setHydrated] = useState(false)
	const [unreachable, setUnreachable] = useState(false)
	const [attempt, setAttempt] = useState(0)
	const [googleReady, setGoogleReady] = useState(false)

	const [authMethod, setAuthMethod] = useState<AuthMethod | null>(null)
	const [savedCurrency, setSavedCurrency] = useState<string | null>(null)
	const [email, setEmail] = useState("")
	const [handle, setHandle] = useState("")
	const [name, setName] = useState("")
	const [pinSet, setPinSet] = useState(false)
	const [hideAmounts, setHideAmounts] = useState(false)

	const [account, setAccount] = useState<StellarAccountFromServer | null>(null)
	const [fundInfo, setFundInfo] = useState<FundFromServer | null>(null)
	const [loan, setLoan] = useState<LoanFromServer | null>(null)
	const [activity, setActivity] = useState<ActivityRow[] | null>(null)
	const [readFailed, setReadFailed] = useState(false)

	/* Goes up on every sign out. An answer asked for by one person must not
	   land on the screen of the next one. */
	const who = useRef(0)

	/** Everything the server knows about who this is. Throws when it cannot. */
	const readIdentity = useCallback(async () => {
		const me = await api.me()
		/* A PIN that could not be read is not a missing PIN. Treating it as
		   one would send somebody who has an account back into signing up. */
		const pin = await api.pinStatus()
		setAuthMethod(me.account.hasPassword ? "email" : "google")
		setSavedCurrency(me.account.displayCurrency)
		setEmail(me.account.email)
		setName(me.account.name)
		setHandle(me.handle ?? "")
		setPinSet(pin.set)
		setStep(!me.handle ? "signedUp" : pin.set ? "accountReady" : "handleSet")
	}, [])

	const forget = useCallback(() => {
		who.current += 1
		setStep("anonymous")
		setAuthMethod(null)
		setSavedCurrency(null)
		setEmail("")
		setHandle("")
		setName("")
		setPinSet(false)
		setAccount(null)
		setFundInfo(null)
		setLoan(null)
		setActivity(null)
		setReadFailed(false)
	}, [])

	/**
	 * Find out who you are, before anything redirects.
	 *
	 * The session cookie is HttpOnly, so this asks the server. Three tries,
	 * because one dropped request on a phone is ordinary, and then it says it
	 * could not get through. It never decides you are signed out: only a 401
	 * from the server says that.
	 */
	useEffect(() => {
		let cancelled = false
		setUnreachable(false)

		async function boot() {
			for (const pause of [0, 1_000, 2_500]) {
				if (pause) await new Promise((done) => setTimeout(done, pause))
				if (cancelled) return
				try {
					await readIdentity()
				} catch (error) {
					if (!(error instanceof ApiError && error.status === 401)) {
						console.error("Could not read the session", error)
						continue
					}
				}
				if (!cancelled) setHydrated(true)
				return
			}
			if (!cancelled) setUnreachable(true)
		}
		void boot()

		api.health().then(
			(health) => {
				if (!cancelled) setGoogleReady(health.google)
			},
			() => {},
		)
		return () => {
			cancelled = true
		}
	}, [attempt, readIdentity])

	/** The account, the position, the loan and the history, read together. */
	const refresh = useCallback(async () => {
		const asker = who.current
		/* The address first, because the rest is asked about an account and
		   this is the call that makes one. */
		const [seen] = await Promise.allSettled([api.stellarAccount()])
		const [position, owed, history] = await Promise.allSettled([
			api.fund(),
			api.loan(),
			api.activity(),
		])
		if (who.current !== asker) return

		for (const result of [seen, position, owed, history]) {
			if (result.status === "rejected") console.error("A read failed", result.reason)
		}
		/* A failed read leaves the last true answer on screen. */
		if (seen.status === "fulfilled") {
			setAccount((had) =>
				seen.value.chainReadable || !had
					? seen.value
					: { ...seen.value, chainReadable: had.chainReadable, balances: had.balances },
			)
		}
		if (position.status === "fulfilled") {
			setFundInfo((had) =>
				position.value.position || !had?.position
					? position.value
					: { ...position.value, position: had.position },
			)
		}
		if (owed.status === "fulfilled") setLoan(owed.value)
		if (history.status === "fulfilled") {
			setActivity((had) => (history.value.ready ? history.value.entries : had))
		}
		setReadFailed(
			seen.status === "rejected" ||
				!seen.value.chainReadable ||
				position.status === "rejected" ||
				!position.value.position,
		)
	}, [])

	/**
	 * Read, then put idle cash to work, then read again if that moved anything.
	 *
	 * CONTEXT.md decided there is no invest button, so cash above the float
	 * goes to work on arrival. The read comes first because a sweep takes as
	 * long as a ledger does, and nobody should wait on it to see their money.
	 *
	 * One at a time. React mounts effects twice in development, and two sweeps
	 * racing means the second reads a position the first has not landed in.
	 */
	const settling = useRef<Promise<void> | null>(null)
	const settle = useCallback(() => {
		settling.current ??= (async () => {
			await refresh()
			try {
				const swept = await api.sweep()
				/* "Nothing idle" can mean another tab, or the page before a
				   reload, already moved it after the read above. Only small
				   change left alone means the read still stands. */
				if (swept.moved || swept.why === "nothing-idle") await refresh()
			} catch (error) {
				console.error("Could not put idle cash to work", error)
				/* Most often a deposit already on its way, which this one lost
				   to. A ledger or two later it has landed. */
				await new Promise((done) => setTimeout(done, 8000))
				await refresh()
			}
		})().finally(() => {
			settling.current = null
		})
		return settling.current
	}, [refresh])

	useEffect(() => {
		if (step === "accountReady") void settle()
	}, [step, settle])

	/* Coming back to the tab reads again, because money can arrive while
	   nobody is looking. */
	useEffect(() => {
		if (step !== "accountReady") return
		const back = () => {
			if (document.visibilityState === "visible") void refresh()
		}
		document.addEventListener("visibilitychange", back)
		return () => document.removeEventListener("visibilitychange", back)
	}, [step, refresh])

	/** Signs one thing the fund does, then reads the result off the ledger. */
	const moveFund = useCallback(
		async (
			kind: "deposit" | "redeem" | "borrow" | "repay",
			amount: number | "all",
			pin: string,
		) => {
			if (!pin) return "Confirm with your PIN."
			/* "all" is only for repaying. Interest ticks every second, so a
			   loan paid off to the penny on screen is never quite paid off
			   by the time it lands, and the pool refunds the difference. */
			const asked = amount === "all" ? "all" : amount.toFixed(7)
			let grant: string
			try {
				grant = (
					await api.verifyPin(pin, `fund.${kind}`, { amount: asked, asset: "XLM" })
				).grant
			} catch (error) {
				return messageFor(error)
			}
			try {
				if (kind === "deposit") await api.fundDeposit(grant, asked)
				else if (kind === "redeem") await api.fundRedeem(grant, asked)
				else if (kind === "borrow") await api.fundBorrow(grant, asked)
				else await api.fundRepay(grant, asked)
			} catch (error) {
				await refresh()
				return lostReply(error)
					? `${LOST} Check the numbers above before trying again.`
					: messageFor(error)
			}
			await refresh()
			return null
		},
		[refresh],
	)

	const sendMoney = useCallback<AccountState["sendMoney"]>(
		async ({ to, amount, asset, pin, memo = "" }) => {
			const asked = amount.toFixed(7)
			let destination: string
			let grant: string
			try {
				/* Resolved before the PIN, because the grant is hashed against
				   the address and not the handle. A handle that changes hands
				   between the two fails the hash instead of paying a stranger. */
				destination = (await api.person(to.trim().replace(/^@/, ""))).address.toUpperCase()
				grant = (
					await api.verifyPin(pin, "stellar.payment", {
						destination,
						amount: asked,
						asset,
						memo,
					})
				).grant
			} catch (error) {
				return { state: "refused", message: messageFor(error) }
			}

			try {
				const paid = await api.pay(grant, destination, asked, asset, memo)
				void refresh()
				return {
					state: "sent",
					hash: paid.hash,
					redeemed: paid.redeemed,
					borrowed: paid.borrowed,
				}
			} catch (error) {
				void refresh()
				if (!lostReply(error)) return { state: "refused", message: messageFor(error) }
				const hash =
					error instanceof ApiError
						? ((error.body as { hash?: string } | null)?.hash ?? null)
						: null
				return { state: "unconfirmed", message: LOST, hash }
			}
		},
		[refresh],
	)

	const position = fundInfo?.position ?? null
	const known = account?.chainReadable === true && position !== null
	const cash = account ? amountOf(account, "XLM") : 0
	const earning = position ? Number(position.shares) : 0

	const value = useMemo<AccountState>(
		() => ({
			step,
			hydrated,
			unreachable,
			retry: () => setAttempt((n) => n + 1),
			authMethod,
			savedCurrency,
			email,
			handle,
			name: name || (handle ? handle.charAt(0).toUpperCase() + handle.slice(1) : ""),
			pinSet,
			address: account?.publicKey ?? null,
			money: known ? "ready" : readFailed ? "unreadable" : "loading",
			balance: cash + earning,
			earning,
			cash,
			usdc: account ? amountOf(account, "USDC") : 0,
			rate: position ? position.netBps / 10_000 : null,
			pending: position ? Number(position.pending) : 0,
			earned:
				position && position.earned !== null && position.earned !== undefined
					? Number(position.earned)
					: null,
			fundInfo,
			loan,
			activity,
			refresh,
			hideAmounts,
			toggleHideAmounts: () => setHideAmounts((v) => !v),
			googleReady,
			forget,
			signUp: async (address, password) => {
				try {
					await api.signUp(address, password)
					await readIdentity()
					return null
				} catch (error) {
					return messageFor(error)
				}
			},
			logIn: async (address, password) => {
				try {
					await api.logIn(address, password)
					await readIdentity()
					return null
				} catch (error) {
					return messageFor(error)
				}
			},
			signOut: async () => {
				/* The cookie is the server's to clear. The screen is cleared
				   either way: somebody who pressed sign out should not be left
				   looking at their balance. */
				await api.logOut().catch((error: unknown) => {
					console.error("Sign out did not reach the server", error)
				})
				forget()
			},
			claimHandle: async (wanted) => {
				try {
					const { handle: claimed } = await api.claimHandle(wanted)
					setHandle(claimed)
					setStep("handleSet")
					return { ok: true, handle: claimed }
				} catch (error) {
					const body =
						error instanceof ApiError
							? (error.body as { message?: string; suggestions?: string[] } | null)
							: null
					return {
						ok: false,
						message: body?.message ?? messageFor(error),
						suggestions: body?.suggestions ?? [],
					}
				}
			},
			setPin: async (pin) => {
				try {
					await api.setPin(pin)
				} catch (error) {
					return messageFor(error)
				}
				setPinSet(true)
				setStep("pinSet")
				return null
			},
			openAccount: async () => {
				try {
					setAccount(await api.stellarAccount())
				} catch (error) {
					return messageFor(error)
				}
				setStep("accountReady")
				return null
			},
			saveName: async (next) => {
				try {
					setName((await api.setName(next)).account.name)
					return null
				} catch (error) {
					return messageFor(error)
				}
			},
			sendMoney,
			earnMore: (amount, pin) => moveFund("deposit", amount, pin),
			moveToBalance: (amount, pin) => moveFund("redeem", amount, pin),
			borrowAgainst: (amount, pin) => moveFund("borrow", amount, pin),
			repayLoan: (amount, pin) => moveFund("repay", amount, pin),
			saveFundSettings: async (float, minimum) => {
				try {
					const { settings } = await api.setFundSettings(float, minimum)
					setFundInfo((info) => (info ? { ...info, settings, ...settings } : info))
					return null
				} catch (error) {
					return messageFor(error)
				}
			},
			resetFundSettings: async () => {
				try {
					const { settings } = await api.resetFundSettings()
					setFundInfo((info) => (info ? { ...info, settings, ...settings } : info))
					return null
				} catch (error) {
					return messageFor(error)
				}
			},
		}),
		[
			step,
			hydrated,
			unreachable,
			authMethod,
			savedCurrency,
			email,
			handle,
			name,
			pinSet,
			account,
			known,
			readFailed,
			cash,
			earning,
			position,
			fundInfo,
			loan,
			activity,
			refresh,
			hideAmounts,
			googleReady,
			forget,
			readIdentity,
			sendMoney,
			moveFund,
		],
	)

	return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}

export function useAccount() {
	const ctx = useContext(AccountContext)
	if (!ctx) {
		throw new Error("useAccount must be used within AccountProvider")
	}
	return ctx
}
