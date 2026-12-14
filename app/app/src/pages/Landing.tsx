import { useRef, useState } from "react"
import { Link } from "react-router-dom"
import { motion, useScroll, useTransform } from "motion/react"
import RevealWords, { settleTime } from "../components/motion/RevealWords"
import ProductShot, { type View } from "../components/marketing/ProductShot"
import styles from "./Landing.module.css"

const HEADLINE = ["One balance,", "every chain"]

const STEPS = [
	{
		id: "signup" as View,
		tab: "Sign up",
		tint: styles.tintBlue,
		title: "No seed phrase to lose",
		body: "Google or an email and a password. Nothing to install, nothing to write down.",
		link: "Create your account",
		to: "/signup",
	},
	{
		id: "arrive" as View,
		tab: "Money arrives",
		tint: styles.tintGreen,
		title: "Bring value from any chain",
		body: "Cash, crypto or tokenized stocks from Stellar, Solana, Ethereum and Robinhood Chain, into one account.",
		link: "See the chains",
		to: "#chains",
	},
	{
		id: "earn" as View,
		tab: "It earns",
		tint: styles.tintCream,
		title: "It works while it sits",
		body: "Your balance is held in BENJI, a tokenized money market fund. Rates vary and are shown live.",
		link: "How custody works",
		to: "#custody",
	},
	{
		id: "spend" as View,
		tab: "Spend it",
		tint: styles.tintViolet,
		title: "Spend without cashing out",
		body: "Spending redeems exactly what you need at that moment. There is no separate cash out step.",
		link: "Create your account",
		to: "/signup",
	},
]

const CHAINS = [
	{ name: "Stellar", status: "live" as const },
	{ name: "Solana", status: "receive" as const },
	{ name: "Robinhood Chain", status: "receive" as const },
	{ name: "Ethereum", status: "receive" as const },
	{ name: "Base", status: "receive" as const },
	{ name: "Arbitrum", status: "receive" as const },
	{ name: "Polygon", status: "receive" as const },
	{ name: "Avalanche", status: "receive" as const },
]

export default function Landing() {
	const heroRef = useRef<HTMLDivElement>(null)
	const [active, setActive] = useState<View>(STEPS[0].id)

	/* Haawi's move: the product shot is scroll linked, scaling up and rising
	   toward the viewport instead of sitting still. */
	const { scrollYProgress } = useScroll({
		target: heroRef,
		offset: ["start start", "end start"],
	})
	const shotScale = useTransform(scrollYProgress, [0, 1], [0.92, 1])
	const shotY = useTransform(scrollYProgress, [0, 1], [0, -56])

	const headlineWords = HEADLINE.join(" ").split(" ").length
	const afterHeadline = settleTime(headlineWords)
	const current = STEPS.find((s) => s.id === active) ?? STEPS[0]

	return (
		<div className={styles.page}>
			<section ref={heroRef} className={styles.hero}>
				<motion.span
					className={`testnet-tag ${styles.heroTag}`}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
				>
					Testnet build
				</motion.span>

				<RevealWords lines={HEADLINE} className="display-xxl" />

				<motion.p
					className={styles.heroSub}
					initial={{ y: 12, opacity: 0 }}
					animate={{ y: 0, opacity: 1 }}
					transition={{ duration: 0.4, delay: afterHeadline - 0.1, ease: [0.2, 0, 0, 1] }}
				>
					Bring in cash, crypto or tokenized stocks from any chain, and it lands
					as one spendable balance that is designed to earn while it sits.
				</motion.p>

				<motion.div
					className={styles.heroActions}
					initial={{ y: 12, opacity: 0 }}
					animate={{ y: 0, opacity: 1 }}
					transition={{ duration: 0.4, delay: afterHeadline, ease: [0.2, 0, 0, 1] }}
				>
					<Link to="/signup" className="btn-primary">
						Create your account
					</Link>
				</motion.div>

				<motion.div
					className={styles.heroShot}
					style={{ scale: shotScale, y: shotY }}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ duration: 0.5, delay: afterHeadline + 0.1, ease: [0.2, 0, 0, 1] }}
				>
					<ProductShot />
				</motion.div>
			</section>

			<section id="how-it-works" className={styles.band}>
				<h2 className={`display-lg ${styles.bandHeading}`}>
					Money in, money working, money out
				</h2>
				<p className={styles.bandSub}>
					Four steps, one account.
				</p>

				<div className={styles.tabs} role="tablist" aria-label="How Rinde works">
					{STEPS.map((s) => (
						<button
							key={s.id}
							role="tab"
							aria-selected={active === s.id}
							className={`${styles.tab} ${active === s.id ? styles.tabActive : ""}`}
							onClick={() => setActive(s.id)}
						>
							{s.tab}
						</button>
					))}
				</div>

				<div className={styles.panel}>
					<motion.div
						key={current.id}
						className={`${styles.panelCopy} ${current.tint}`}
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
					>
						<span className={`label ${styles.panelLabel}`}>{current.tab}</span>
						<h3 className={`display-md ${styles.panelTitle}`}>{current.title}</h3>
						<p className={styles.panelBody}>{current.body}</p>
						{current.to.startsWith("/") ? (
							<Link to={current.to} className="btn-link">
								{current.link}
							</Link>
						) : (
							<a href={current.to} className="btn-link">
								{current.link}
							</a>
						)}
					</motion.div>

					<motion.div
						key={`${current.id}-shot`}
						className={styles.panelShot}
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: 0.2, delay: 0.04, ease: [0.2, 0, 0, 1] }}
					>
						<ProductShot view={current.id} compact />
					</motion.div>
				</div>
			</section>

			<section id="custody" className={styles.dark}>
				<div className={styles.darkInner}>
					<h2 className={`display-lg ${styles.darkHeading}`}>
						Most wallets make you the vault.
						<span className={styles.darkAccent}>Rinde does not.</span>
					</h2>
					<div className={styles.darkGrid}>
						<p>
							Custody runs on threshold signatures. No single machine ever holds
							a whole private key.
						</p>
						<p>
							Signing in opens the app. Moving money asks for your PIN or
							biometric every time.
						</p>
						<p>
							This build runs on Stellar testnet with sandboxed rails. No real
							money moves here yet, and we say so.
						</p>
					</div>
				</div>
			</section>

			<section id="chains" className={styles.section}>
				<h2 className={`display-lg ${styles.sectionHeading}`}>
					Stellar is home. Everywhere else is a door in.
				</h2>
				<p className={styles.sectionSub}>
					Value from any chain below arrives on Stellar as spendable balance.
				</p>
				<ul className={styles.chainList}>
					{CHAINS.map((chain) => (
						<li key={chain.name} className={styles.chainRow}>
							<span
								className={`${styles.chainDot} ${
									chain.status === "live" ? styles.chainDotLive : ""
								}`}
							/>
							<span className={styles.chainName}>{chain.name}</span>
							<span className={styles.chainStatus}>
								{chain.status === "live" ? "Live" : "Receive from"}
							</span>
						</li>
					))}
				</ul>
			</section>

			<section className={styles.closing}>
				<h2 className={`display-md ${styles.closingHeading}`}>
					Put your money somewhere it works.
				</h2>
				<Link to="/signup" className="btn-primary">
					Create your account
				</Link>
			</section>
		</div>
	)
}
