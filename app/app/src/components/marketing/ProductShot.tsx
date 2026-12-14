import styles from "./ProductShot.module.css"

/* A faithful DOM render of the Rinde account surface, used as the hero's
   product shot and inside the feature band. Rendered rather than screenshotted
   so it stays crisp at any size and never drifts from the real UI.

   Each feature tab shows a different view of the same chrome, so the band
   reads as one product rather than four pictures of the same screen. */

export type View = "overview" | "signup" | "arrive" | "earn" | "spend"

type Row = { label: string; meta: string; amount: string }

type Screen = {
	active: string
	crumb: string
	cardLabel: string
	value: string
	unit: string
	meta: string[]
	listTitle: string
	rows: Row[]
}

const SCREENS: Record<View, Screen> = {
	overview: {
		active: "Home",
		crumb: "Account / Overview",
		cardLabel: "Available to spend",
		value: "1,284.60",
		unit: "USDC",
		meta: ["Earning on 1,284.60", "BENJI"],
		listTitle: "Recent",
		rows: [
			{ label: "From Ada", meta: "Stellar", amount: "+ 12.00" },
			{ label: "Split, lunch", meta: "3 people", amount: "- 4.50" },
			{ label: "From Base", meta: "Bridged", amount: "+ 40.00" },
		],
	},
	signup: {
		active: "Home",
		crumb: "Account / New",
		cardLabel: "Your handle",
		value: "@ada",
		unit: "",
		meta: ["Locked with a PIN", "No seed phrase"],
		listTitle: "Setup",
		rows: [
			{ label: "Email confirmed", meta: "Sign in", amount: "Done" },
			{ label: "PIN set", meta: "Money gate", amount: "Done" },
			{ label: "Account created", meta: "Stellar", amount: "Done" },
		],
	},
	arrive: {
		active: "Wallet",
		crumb: "Wallet / Incoming",
		cardLabel: "Arriving now",
		value: "40.00",
		unit: "USDC",
		meta: ["From Base", "Bridging"],
		listTitle: "Incoming",
		rows: [
			{ label: "From Base", meta: "Bridged", amount: "+ 40.00" },
			{ label: "From Solana", meta: "Bridged", amount: "+ 25.00" },
			{ label: "From Ada", meta: "Stellar", amount: "+ 12.00" },
		],
	},
	earn: {
		active: "Home",
		crumb: "Account / Earning",
		cardLabel: "Earning on",
		value: "1,284.60",
		unit: "USDC",
		meta: ["Held in BENJI", "Rate shown live"],
		listTitle: "Yield",
		rows: [
			{ label: "Today", meta: "BENJI", amount: "+ 0.11" },
			{ label: "Yesterday", meta: "BENJI", amount: "+ 0.10" },
			{ label: "This month", meta: "BENJI", amount: "+ 2.94" },
		],
	},
	spend: {
		active: "Send",
		crumb: "Send / Confirm",
		cardLabel: "Sending",
		value: "24.00",
		unit: "USDC",
		meta: ["To @kofi", "Redeemed at send"],
		listTitle: "Summary",
		rows: [
			{ label: "Balance after", meta: "Still earning", amount: "1,260.60" },
			{ label: "Network fee", meta: "Stellar", amount: "0.00001" },
			{ label: "Arrives", meta: "@kofi", amount: "Instant" },
		],
	},
}

const RAIL = ["Home", "Wallet", "Send", "Split", "Settings"]

export default function ProductShot({
	view = "overview",
	compact = false,
}: {
	view?: View
	compact?: boolean
}) {
	const s = SCREENS[view]

	return (
		<div className={`${styles.frame} ${compact ? styles.compact : ""}`}>
			<aside className={styles.rail}>
				<span className={styles.railMark}>Rinde</span>
				<nav className={styles.railNav}>
					{RAIL.map((item) => (
						<span
							key={item}
							className={item === s.active ? styles.railItemActive : styles.railItem}
						>
							{item}
						</span>
					))}
				</nav>
			</aside>

			<div className={styles.body}>
				<header className={styles.topbar}>
					<span className={styles.crumb}>{s.crumb}</span>
					<span className={styles.chip}>Testnet</span>
				</header>

				<div className={styles.balanceCard}>
					<span className={styles.balanceLabel}>{s.cardLabel}</span>
					<div className={styles.balanceRow}>
						<span className={`${styles.balanceValue} numeric`}>{s.value}</span>
						{s.unit ? <span className={styles.balanceUnit}>{s.unit}</span> : null}
					</div>
					<div className={styles.balanceMeta}>
						<span className="numeric">{s.meta[0]}</span>
						<span className={styles.dot} />
						<span className="numeric">{s.meta[1]}</span>
					</div>
				</div>

				<div className={styles.listCard}>
					<div className={styles.listHead}>
						<span>{s.listTitle}</span>
						<span className={styles.listLink}>View all</span>
					</div>
					{s.rows.map((r) => (
						<div key={r.label} className={styles.row}>
							<span className={styles.rowDot} />
							<span className={styles.rowLabel}>{r.label}</span>
							<span className={styles.rowMeta}>{r.meta}</span>
							<span className={`${styles.rowAmount} numeric`}>{r.amount}</span>
						</div>
					))}
				</div>
			</div>
		</div>
	)
}
