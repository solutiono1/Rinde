import { Link } from "react-router-dom"
import styles from "./Landing.module.css"

const HOW_IT_WORKS = [
	{
		step: "1",
		title: "Sign up",
		body: "Google or email + password. No seed phrase, no wallet extension to install.",
	},
	{
		step: "2",
		title: "Money arrives from anywhere",
		body: "Cash, crypto, or tokenized stocks from Stellar, Solana, Ethereum, Robinhood Chain — one account, any chain.",
	},
	{
		step: "3",
		title: "It works for you",
		body: "Every dollar sits in BENJI, a real tokenized money-market fund, earning yield the moment it lands.",
	},
	{
		step: "4",
		title: "Spend normally",
		body: "It's still yours. Spending redeems exactly what's needed, invisibly — no cash-out step.",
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
	return (
		<div className={styles.page}>
			<section className={styles.hero}>
				<span className="testnet-tag">Testnet build — live demo</span>
				<h1>Your money, any chain, always yielding.</h1>
				<p className={styles.heroSub}>
					Rinde is a multichain neobank. Bring in cash, crypto, or tokenized
					stocks from anywhere — it becomes one balance that never stops
					earning, until the instant you spend it.
				</p>
				<div className={styles.heroActions}>
					<Link to="/signup" className="btn-primary">
						Create your Rinde account
					</Link>
					<a href="#how-it-works" className="btn-secondary">
						See how it works
					</a>
				</div>
			</section>

			<section id="how-it-works" className={styles.section}>
				<h2>How it works</h2>
				<div className={styles.howItWorksGrid}>
					{HOW_IT_WORKS.map((item) => (
						<div key={item.step} className={`rinde-card ${styles.howCard}`}>
							<span className={styles.stepNumber}>{item.step}</span>
							<h3>{item.title}</h3>
							<p>{item.body}</p>
						</div>
					))}
				</div>
			</section>

			<section className={styles.section}>
				<h2>What "Rinde holds your keys" actually means</h2>
				<div className={styles.trustGrid}>
					<div className={`rinde-card ${styles.trustCard}`}>
						<h3>Custodial by design</h3>
						<p>
							Rinde is a custodial wallet, like your bank — we manage the
							keys so you never have to manage a seed phrase. Custody runs on
							Turnkey's threshold signatures: no single machine ever holds a
							complete private key.
						</p>
					</div>
					<div className={`rinde-card ${styles.trustCard}`}>
						<h3>A second lock on spending</h3>
						<p>
							Signing in gets you into the app. Moving money needs a separate
							PIN or device biometric every time — two different locks, not
							one toggle.
						</p>
					</div>
					<div className={`rinde-card ${styles.trustCard}`}>
						<h3>Honest about where we are</h3>
						<p>
							This build runs on Stellar testnet with sandboxed fiat
							rails. Nothing here moves real money yet — that's a deliberate,
							disclosed choice, not a hidden limitation.
						</p>
					</div>
				</div>
			</section>

			<section id="chains" className={styles.section}>
				<h2>Chains</h2>
				<p className={styles.sectionSub}>
					Stellar is where your balance actually lives and yields. Every
					other chain below is a door in — bring value from there, it
					arrives on Stellar as spendable, yielding cash.
				</p>
				<div className={styles.chainStrip}>
					{CHAINS.map((chain) => (
						<div key={chain.name} className={styles.chainPill}>
							<span
								className={`${styles.chainDot} ${chain.status === "live" ? styles.chainDotLive : styles.chainDotReceive}`}
							/>
							{chain.name}
							<span className={styles.chainLabel}>
								{chain.status === "live" ? "live" : "receive from"}
							</span>
						</div>
					))}
				</div>
			</section>

			<section className={`${styles.section} ${styles.ctaSection}`}>
				<h2>Build with Rinde</h2>
				<p className={styles.sectionSub}>
					REST API, an MCP server, and a TypeScript SDK for agents and
					developers moving money through Rinde's rails.
				</p>
				<Link to="/developers" className="btn-secondary">
					Developer docs
				</Link>
			</section>
		</div>
	)
}
