import { useEffect, useRef, useState } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"
import { motion, AnimatePresence } from "motion/react"
import styles from "./MarketingLayout.module.css"
import { useMockAccount } from "../../providers/MockAccountProvider"

/* Barister's move, measured from the recording: the headline lands first and
   the chrome arrives after it settles. On the landing page the headline is
   four words, so the nav waits 0.76s. Everywhere else it is already there. */
const NAV_DELAY = 0.76

/* Where the project talks. Change this one line when the account moves; the
   footer reads it rather than holding the URL inline. */
const X_URL = "https://x.com/rinde_app"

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
			{ label: "How it works", to: "/#how-it-works" },
			{ label: "How custody works", to: "/#custody" },
		],
	},
]

/* X's own mark, used to label the link to the account there. */
function XMark() {
	return (
		<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
		</svg>
	)
}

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
	/* Haawi runs the sky behind its own header, so the header there carries no
	   surface of its own. Every other page keeps the cream bar. */
	const onSky = pathname === "/"
	/* With a session in the browser the door is already open, so the bar says
	   so rather than asking a signed in person to sign up again. */
	const { step, hydrated } = useMockAccount()
	const signedIn = hydrated && step === "accountReady"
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
				className={`${styles.header} ${onSky ? styles.headerOnSky : ""}`}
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
						{signedIn ? (
							<Link
								to="/home"
								className={styles.barCta}
								onMouseEnter={hide}
								onFocus={hide}
							>
								Open app
							</Link>
						) : (
							<>
								<Link
									to="/login"
									className={styles.barLink}
									onMouseEnter={hide}
									onFocus={hide}
								>
									Log in
								</Link>
								<Link
									to="/signup"
									className={styles.barCta}
									onMouseEnter={hide}
									onFocus={hide}
								>
									Get started
								</Link>
							</>
						)}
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

			<main className={`${styles.main} ${onSky ? styles.mainOnSky : ""}`}>
				<Outlet />
			</main>

			{/* Pagor's footer shape: one big line, a short promise, the three
			    links that actually go somewhere, then the fine print under a
			    wordmark that runs off the bottom of the page. */}
			<footer className={styles.footer}>
				<div className={styles.footerLead}>
					<h2 className={styles.footerHeading}>Follow the build.</h2>
					<p className={styles.footerSub}>
						Release notes, developer guides and direct answers from the people
						building Rinde on Stellar.
					</p>
					<nav className={styles.footerLinks} aria-label="Footer">
						<Link to="/developers">Docs</Link>
						<a href="mailto:hello@rinde.app">Email the team</a>
						<a
							href="https://github.com/solutiono1/rinde/issues"
							target="_blank"
							rel="noreferrer noopener"
						>
							Support
						</a>
					</nav>
				</div>

				<div className={styles.footerBase}>
					<span className={styles.footerLogo}>Rinde</span>
					<nav className={styles.footerLegal} aria-label="Legal">
						<Link to="/terms">Terms</Link>
						<Link to="/privacy">Privacy</Link>
						<Link to="/cookies">Cookies</Link>
						<a
							href={X_URL}
							target="_blank"
							rel="noreferrer noopener"
							aria-label="Rinde on X"
							className={styles.footerIcon}
						>
							<XMark />
						</a>
					</nav>
					<span className={styles.footerNote}>
						2026 Rinde. Testnet build for Stellar Hacks: Full Orbit. Rinde is
						not a bank, holds no deposits, and no real money moves here.
					</span>
				</div>

				<span className={styles.footerMark} aria-hidden="true">
					Rinde
				</span>
			</footer>
		</div>
	)
}
