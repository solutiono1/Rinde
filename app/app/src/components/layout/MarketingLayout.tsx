import { Link, Outlet } from "react-router-dom"
import styles from "./MarketingLayout.module.css"

export default function MarketingLayout() {
	return (
		<div className={styles.layout}>
			<header className={styles.header}>
				<Link to="/" className={styles.logo}>
					Rinde
				</Link>
				<nav className={styles.nav}>
					<a href="#how-it-works">How it works</a>
					<a href="#chains">Chains</a>
					<Link to="/developers">Developers</Link>
				</nav>
				<Link to="/signup" className="btn-primary">
					Get started
				</Link>
			</header>

			<main className={styles.main}>
				<Outlet />
			</main>

			<footer className={styles.footer}>
				<span className={styles.footerLogo}>Rinde</span>
				<nav className={styles.footerNav}>
					<a href="https://github.com/solutiono1/rinde" target="_blank" rel="noreferrer">
						GitHub
					</a>
					<Link to="/developers">Build with Rinde</Link>
					<a href="#legal">Terms</a>
					<a href="#legal">Privacy</a>
				</nav>
				<span className={styles.footerNote}>
					Testnet build — Stellar Hacks: Full Orbit, December 2026.
				</span>
			</footer>
		</div>
	)
}
