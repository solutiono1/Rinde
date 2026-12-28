import { useEffect, useRef, useState } from "react"
import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom"
import {
	ArrowUpRight,
	House,
	Link2,
	LifeBuoy,
	MoreHorizontal,
	PieChart,
	Settings,
	LineChart,
	PiggyBank,
	Rocket,
	Split,
	Wallet,
	type LucideIcon,
} from "lucide-react"
import TopBar from "../app/TopBar"
import Unreachable from "../app/Unreachable"
import {
	useAccount,
	type OnboardingStep,
} from "../../providers/AccountProvider"
import styles from "./AppShell.module.css"

/* Haawi's dashboard shape: a dark rail down the left, the work on the right.
   Same routes, same destinations as the old top bar. Icons are Lucide (ISC),
   the same open set Haawi's rail uses. */

type Entry = { to: string; label: string; icon: LucideIcon }

const NAV_MAIN: Entry[] = [
	{ to: "/home", label: "Home", icon: House },
	{ to: "/wallet", label: "Wallet", icon: Wallet },
	{ to: "/earn", label: "Earn", icon: PiggyBank },
	{ to: "/shares", label: "Shares", icon: LineChart },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/split", label: "Split", icon: Split },
]

/**
 * The phone's tab bar.
 *
 * Four, and not the nine the rail carries. A bottom bar that scrolls
 * sideways is a bottom bar nobody reaches the end of, and at nine the labels
 * truncate into initials. Both references we are working from settle on four
 * or five with everything else behind one more: the destinations a person
 * opens to look at something live here, and the things they *do* are the
 * buttons on the home screen and the sheet behind More.
 */
const NAV_PHONE: Entry[] = [
	{ to: "/home", label: "Home", icon: House },
	{ to: "/wallet", label: "Wallet", icon: Wallet },
	{ to: "/shares", label: "Shares", icon: LineChart },
	{ to: "/earn", label: "Earn", icon: PiggyBank },
]

const NAV_MORE: Entry[] = [
	{ to: "/send-out", label: "Send out", icon: Rocket },
	{ to: "/leash", label: "Leash", icon: Link2 },
	{ to: "/pledge", label: "Pledge", icon: PieChart },
]

/** Everything the phone's four do not carry, in the sheet behind More. */
const NAV_SHEET: Entry[] = [
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/split", label: "Split", icon: Split },
	{ to: "/send-out", label: "Send out", icon: Rocket },
	{ to: "/leash", label: "Leash", icon: Link2 },
	{ to: "/pledge", label: "Pledge", icon: PieChart },
	{ to: "/settings", label: "Settings", icon: Settings },
]

/* Help then Settings, the pair every reference closes its rail with. The
   Soroban console is a developer tool, not a place a person goes, so it lives
   in the command palette instead of taking a seat here. */
const NAV_FOOT: Entry[] = [
	{ to: "/#faq", label: "Help", icon: LifeBuoy },
	{ to: "/settings", label: "Settings", icon: Settings },
]

function Item({ to, label, icon: Icon }: Entry) {
	return (
		<NavLink
			to={to}
			className={({ isActive }) => (isActive ? styles.navActive : styles.navLink)}
		>
			<Icon className={styles.navIcon} size={18} strokeWidth={1.75} aria-hidden="true" />
			<span className={styles.navLabel}>{label}</span>
		</NavLink>
	)
}

/** Where somebody who is signed in but not finished should be.

    Keyed by the steps that can actually reach it, so adding a step to
    OnboardingStep fails here rather than redirecting to nowhere. */
const ONBOARDING_STEP: Record<
	Exclude<OnboardingStep, "anonymous" | "accountReady">,
	string
> = {
	signedUp: "/signup/handle",
	handleSet: "/signup/pin",
	pinSet: "/signup/ready",
}

export default function AppShell() {
	const { step, hydrated, unreachable, retry } = useAccount()
	/* Somebody who was signed in and then signed out is going to the front
	   door, not back to the page they quit from. The page is only remembered
	   for a link opened by a stranger, a payment link most of all. */
	const wasIn = useRef(false)
	if (step === "accountReady") wasIn.current = true
	const { pathname, search } = useLocation()
	const [moreOpen, setMoreOpen] = useState(false)

	/* Going somewhere closes it. A sheet still sitting open over the page you
	   just asked for is the kind of thing that makes an app feel broken. */
	useEffect(() => setMoreOpen(false), [pathname])

	/* The signed in half of the app is behind the session. Wait until we know
	   who you are before deciding, or a reload would bounce a signed in person
	   out to the door they already came through. */
	if (!hydrated) {
		return unreachable ? (
			<main className={styles.main}>
				<Unreachable
					line="Rinde cannot be reached right now. Your money has not moved."
					onRetry={retry}
				/>
			</main>
		) : null
	}
	if (step === "anonymous") {
		return (
			<Navigate
				to="/login"
				replace
				state={wasIn.current ? undefined : { from: `${pathname}${search}` }}
			/>
		)
	}
	/* Signed in, but the account is not finished. Coming back from Google
	   lands here with a session and no handle, and the right answer is the
	   next step of signing up, not the sign in page again. */
	if (step !== "accountReady") {
		return <Navigate to={ONBOARDING_STEP[step]} replace />
	}

	return (
		<div className={styles.layout}>
			<aside className={styles.rail}>
				<NavLink to="/" className={styles.logo}>
					Rinde
				</NavLink>

				<nav className={styles.nav} aria-label="Account">
					{NAV_MAIN.map((i) => (
						<Item key={i.to} {...i} />
					))}
					<span className={styles.rule} />
					{NAV_MORE.map((i) => (
						<Item key={i.to} {...i} />
					))}
				</nav>

				<nav className={styles.navFoot} aria-label="Settings">
					{NAV_FOOT.map((i) => (
						<Item key={i.to} {...i} />
					))}
				</nav>
			</aside>

			<div className={styles.body}>
				<TopBar />
				<main className={styles.main}>
					<Outlet />
				</main>
			</div>

			{/* The phone's own bar. Hidden above 860, where the rail is back. */}
			<nav className={styles.tabBar} aria-label="Account">
				{NAV_PHONE.map((i) => (
					<Item key={i.to} {...i} />
				))}
				<button
					type="button"
					className={styles.tabMore}
					onClick={() => setMoreOpen((open) => !open)}
					aria-expanded={moreOpen}
					aria-haspopup="menu"
				>
					<MoreHorizontal
						className={styles.navIcon}
						size={18}
						strokeWidth={1.75}
						aria-hidden="true"
					/>
					<span className={styles.navLabel}>More</span>
				</button>
			</nav>

			{moreOpen ? (
				<>
					{/* Tapping away closes it, which is what a sheet does. */}
					<button
						type="button"
						className={styles.sheetScrim}
						aria-label="Close"
						onClick={() => setMoreOpen(false)}
					/>
					<div className={styles.sheet} role="menu">
						<span className={styles.sheetGrip} aria-hidden="true" />
						{NAV_SHEET.map((i) => (
							<Item key={i.to} {...i} />
						))}
					</div>
				</>
			) : null}
		</div>
	)
}
