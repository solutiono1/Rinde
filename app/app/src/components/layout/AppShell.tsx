import { NavLink, Outlet } from "react-router-dom"
import styles from "./AppShell.module.css"

const NAV_ITEMS = [
	{ to: "/home", label: "Home" },
	{ to: "/wallet", label: "Wallet" },
	{ to: "/settings", label: "Settings" },
]

export default function AppShell() {
	return (
		<div className={styles.layout}>
			<header className={styles.header}>
				<span className={styles.logo}>Rinde</span>
				<nav className={styles.nav}>
					{NAV_ITEMS.map((item) => (
						<NavLink
							key={item.to}
							to={item.to}
							className={({ isActive }) =>
								isActive ? styles.navActive : styles.navLink
							}
						>
							{item.label}
						</NavLink>
					))}
				</nav>
				<span className="testnet-tag">Testnet</span>
			</header>
			<main className={styles.main}>
				<Outlet />
			</main>
		</div>
	)
}
