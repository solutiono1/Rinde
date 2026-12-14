import { NavLink, Outlet } from "react-router-dom"
import styles from "./AppShell.module.css"

/* Haawi's dashboard shape: a dark rail down the left, the work on the right.
   Same routes, same destinations as the old top bar. */

const NAV_MAIN = [
	{ to: "/home", label: "Home" },
	{ to: "/wallet", label: "Wallet" },
	{ to: "/send", label: "Send" },
	{ to: "/split", label: "Split" },
]

const NAV_MORE = [
	{ to: "/leash", label: "Leash" },
	{ to: "/pledge", label: "Pledge" },
]

const NAV_FOOT = [
	{ to: "/settings", label: "Settings" },
	{ to: "/debug", label: "Contracts" },
]

function Item({ to, label }: { to: string; label: string }) {
	return (
		<NavLink
			to={to}
			className={({ isActive }) => (isActive ? styles.navActive : styles.navLink)}
		>
			<span className={styles.navDot} />
			{label}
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
