import { Link, Outlet, useLocation } from "react-router-dom"
import { motion } from "motion/react"
import styles from "./MarketingLayout.module.css"

/* Barister's move, measured from the recording: the headline lands first and
   the chrome arrives after it settles. On the landing page the headline is
   four words, so the nav waits 0.76s. Everywhere else it is already there. */
const NAV_DELAY = 0.76

export default function MarketingLayout() {
	const { pathname } = useLocation()
	const delay = pathname === "/" ? NAV_DELAY : 0

	return (
		<div className={styles.layout}>
			<motion.header
				className={styles.header}
				initial={{ y: -12, opacity: 0 }}
				animate={{ y: 0, opacity: 1 }}
				transition={{ duration: 0.4, delay, ease: [0.2, 0, 0, 1] }}
			>
				<Link to="/" className={styles.logo}>
					Rinde
				</Link>
				<nav className={styles.nav}>
					<a href="#how-it-works">How it works</a>
					<a href="#custody">Custody</a>
					<a href="#chains">Chains</a>
					<Link to="/developers">Developers</Link>
				</nav>
				<Link to="/signup" className="btn-primary">
					Get started
				</Link>
			</motion.header>

			<main className={styles.main}>
				<Outlet />
			</main>

			<footer className={styles.footer}>
				<div className={styles.footerTop}>
					<span className={styles.footerLogo}>Rinde</span>
					<nav className={styles.footerNav}>
						<a
							href="https://github.com/solutiono1/rinde"
							target="_blank"
							rel="noreferrer"
						>
							GitHub
						</a>
						<Link to="/developers">Build with Rinde</Link>
						<Link to="/terms">Terms</Link>
						<Link to="/privacy">Privacy</Link>
					</nav>
				</div>
				<span className={styles.footerNote}>
					Testnet build. Stellar Hacks: Full Orbit, December 2026. Rinde is not a
					bank and does not hold deposits. No real money moves in this build.
				</span>
			</footer>
		</div>
	)
}
