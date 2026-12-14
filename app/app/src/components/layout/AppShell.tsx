import { NavLink, Outlet } from "react-router-dom"
import {
	ArrowUpRight,
	House,
	Link2,
	LifeBuoy,
	PieChart,
	Settings,
	Split,
	Wallet,
	type LucideIcon,
} from "lucide-react"
import styles from "./AppShell.module.css"

/* Haawi's dashboard shape: a dark rail down the left, the work on the right.
   Same routes, same destinations as the old top bar. Icons are Lucide (ISC),
   the same open set Haawi's rail uses. */

type Entry = { to: string; label: string; icon: LucideIcon }

const NAV_MAIN: Entry[] = [
	{ to: "/home", label: "Home", icon: House },
	{ to: "/wallet", label: "Wallet", icon: Wallet },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/split", label: "Split", icon: Split },
]

const NAV_MORE: Entry[] = [
	{ to: "/leash", label: "Leash", icon: Link2 },
	{ to: "/pledge", label: "Pledge", icon: PieChart },
]

const NAV_FOOT: Entry[] = [
	{ to: "/settings", label: "Settings", icon: Settings },
	{ to: "/debug", label: "Contracts", icon: LifeBuoy },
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
				<header className={styles.topbar}>
					<span className={styles.crumb}>Account</span>
					<span className="testnet-tag">Testnet</span>
				</header>
				<main className={styles.main}>
					<Outlet />
				</main>
			</div>
		</div>
	)
}
