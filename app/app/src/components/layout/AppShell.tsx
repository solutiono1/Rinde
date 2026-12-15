import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom"
import {
	ArrowUpRight,
	House,
	Link2,
	LifeBuoy,
	PieChart,
	Settings,
	PiggyBank,
	Rocket,
	Split,
	Wallet,
	type LucideIcon,
} from "lucide-react"
import TopBar from "../app/TopBar"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./AppShell.module.css"

/* Haawi's dashboard shape: a dark rail down the left, the work on the right.
   Same routes, same destinations as the old top bar. Icons are Lucide (ISC),
   the same open set Haawi's rail uses. */

type Entry = { to: string; label: string; icon: LucideIcon }

const NAV_MAIN: Entry[] = [
	{ to: "/home", label: "Home", icon: House },
	{ to: "/wallet", label: "Wallet", icon: Wallet },
	{ to: "/earn", label: "Earn", icon: PiggyBank },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/split", label: "Split", icon: Split },
]

const NAV_MORE: Entry[] = [
	{ to: "/send-out", label: "Send out", icon: Rocket },
	{ to: "/leash", label: "Leash", icon: Link2 },
	{ to: "/pledge", label: "Pledge", icon: PieChart },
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

export default function AppShell() {
	const { step, hydrated } = useMockAccount()
	const { pathname } = useLocation()

	/* The signed in half of the app is behind the session. Wait for the cookie
	   to be read before deciding, or a reload would bounce a signed in person
	   out to the door they already came through. */
	if (!hydrated) return null
	if (step !== "accountReady") {
		return <Navigate to="/login" replace state={{ from: pathname }} />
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
		</div>
	)
}
