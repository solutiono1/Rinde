import { useEffect, useRef, useState } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"
import { motion, AnimatePresence } from "motion/react"
import styles from "./MarketingLayout.module.css"

/* Barister's move, measured from the recording: the headline lands first and
   the chrome arrives after it settles. On the landing page the headline is
   four words, so the nav waits 0.76s. Everywhere else it is already there. */
const NAV_DELAY = 0.76

/* Every destination below exists. Nothing here points at a dead anchor. */
const DEV_MENU = [
	{
		heading: "Build",
		items: [
			{ label: "API reference", to: "/developers" },
			{ label: "Contract explorer", to: "/debug" },
			{
				label: "GitHub",
				to: "https://github.com/solutiono1/rinde",
				external: true,
			},
		],
	},
	{
		heading: "Network",
		items: [
			{ label: "Supported chains", to: "/#chains" },
			{ label: "How custody works", to: "/#custody" },
		],
	},
]

function Caret({ open }: { open: boolean }) {
	return (
		<svg
			className={`${styles.caret} ${open ? styles.caretOpen : ""}`}
			width="10"
			height="6"
			viewBox="0 0 10 6"
			fill="none"
			aria-hidden="true"
		>
			<path
				d="M1 1l4 4 4-4"
				stroke="currentColor"
				strokeWidth="1.6"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	)
}

export default function MarketingLayout() {
	const { pathname } = useLocation()
	const delay = pathname === "/" ? NAV_DELAY : 0
	const [open, setOpen] = useState(false)
	const wrap = useRef<HTMLDivElement>(null)
	const closeTimer = useRef<number | undefined>(undefined)

	/* Hover opens it, but it has to survive the gap between the trigger and the
	   panel, and it has to work from the keyboard. */
	const show = () => {
		window.clearTimeout(closeTimer.current)
		setOpen(true)
	}
	const hide = () => {
		window.clearTimeout(closeTimer.current)
		closeTimer.current = window.setTimeout(() => setOpen(false), 120)
	}

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setOpen(false)
		}
		const onClick = (e: MouseEvent) => {
			if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
		}
		document.addEventListener("keydown", onKey)
		document.addEventListener("mousedown", onClick)
		return () => {
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("mousedown", onClick)
			window.clearTimeout(closeTimer.current)
		}
	}, [])

	useEffect(() => setOpen(false), [pathname])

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

				<div className={styles.navWrap} ref={wrap} onMouseLeave={hide}>
					<nav className={styles.bar} aria-label="Main">
						<div className={styles.barLinks}>
						<a href="/#how-it-works" className={styles.barLink}>
							How it works
						</a>
						<a href="/#custody" className={styles.barLink}>
							Custody
						</a>
						<button
							type="button"
							className={`${styles.barLink} ${open ? styles.barTriggerOpen : ""}`}
							aria-expanded={open}
							aria-haspopup="true"
							onMouseEnter={show}
							onFocus={show}
							onClick={() => setOpen((v) => !v)}
						>
							Developers
							<Caret open={open} />
						</button>
						</div>
						<Link
							to="/signup"
							className={styles.barCta}
							onMouseEnter={hide}
							onFocus={hide}
						>
							Get started
						</Link>
					</nav>

					<AnimatePresence>
						{open ? (
							<motion.div
								className={styles.panel}
								initial={{ opacity: 0, y: -6 }}
								animate={{ opacity: 1, y: 0 }}
								exit={{ opacity: 0, y: -6 }}
								transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
								onMouseEnter={show}
							>
								{DEV_MENU.map((col) => (
									<div key={col.heading} className={styles.panelCol}>
										<span className={`label ${styles.panelHeading}`}>
											{col.heading}
										</span>
										{col.items.map((item) =>
											"external" in item && item.external ? (
												<a
													key={item.label}
													href={item.to}
													target="_blank"
													rel="noreferrer"
													className={styles.panelLink}
												>
													{item.label}
													<span aria-hidden="true">&rarr;</span>
												</a>
											) : item.to.startsWith("/#") ? (
												<a
													key={item.label}
													href={item.to}
													className={styles.panelLink}
												>
													{item.label}
													<span aria-hidden="true">&rarr;</span>
												</a>
											) : (
												<Link
													key={item.label}
													to={item.to}
													className={styles.panelLink}
												>
													{item.label}
													<span aria-hidden="true">&rarr;</span>
												</Link>
											),
										)}
									</div>
								))}
							</motion.div>
						) : null}
					</AnimatePresence>
				</div>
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
