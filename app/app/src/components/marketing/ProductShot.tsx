import { useLayoutEffect, useRef, useState } from "react"
import {
	Activity,
	ArrowUpRight,
	House,
	LifeBuoy,
	Link2,
	PieChart,
	Settings,
	Split,
	Wallet,
	type LucideIcon,
} from "lucide-react"
import styles from "./ProductShot.module.css"

/* A faithful DOM render of the Rinde account surface at real desktop
   proportions, used as the hero's product shot and inside the feature band.
   Rendered rather than screenshotted so it stays crisp at any size and never
   drifts from the real UI.

   Each feature tab shows a different view of the same chrome, so the band
   reads as one product rather than four pictures of the same screen. */

export type View = "overview" | "signup" | "arrive" | "earn" | "spend"

type Row = { label: string; meta: string; amount: string; tone?: "in" | "out" }
type Stat = { label: string; value: string }

type Screen = {
	active: string
	crumb: string
	title: string
	cardLabel: string
	value: string
	unit: string
	meta: string[]
	stats: Stat[]
	listTitle: string
	rows: Row[]
}

const SCREENS: Record<View, Screen> = {
	overview: {
		active: "Home",
		crumb: "Account / Overview",
		title: "Your account",
		cardLabel: "Available to spend",
		value: "1,284.60",
		unit: "USDC",
		meta: ["Earning on 1,284.60", "BENJI"],
		stats: [
			{ label: "Earning", value: "100%" },
			{ label: "Chains", value: "4" },
			{ label: "This month", value: "+ 2.94" },
		],
		listTitle: "Recent",
		rows: [
			{ label: "From Ada", meta: "Stellar", amount: "+ 12.00", tone: "in" },
			{ label: "Split, lunch", meta: "3 people", amount: "- 4.50", tone: "out" },
			{ label: "From Base", meta: "Bridged", amount: "+ 40.00", tone: "in" },
			{ label: "To @kofi", meta: "Stellar", amount: "- 24.00", tone: "out" },
			{ label: "From Solana", meta: "Bridged", amount: "+ 25.00", tone: "in" },
		],
	},
	signup: {
		active: "Home",
		crumb: "Account / New",
		title: "Welcome to Rinde",
		cardLabel: "Your handle",
		value: "@ada",
		unit: "",
		meta: ["Locked with a PIN", "No seed phrase"],
		stats: [
			{ label: "Setup", value: "3 of 3" },
			{ label: "Keys held", value: "0" },
			{ label: "Ready", value: "Yes" },
		],
		listTitle: "Setup",
		rows: [
			{ label: "Email confirmed", meta: "Sign in", amount: "Done" },
			{ label: "PIN set", meta: "Money gate", amount: "Done" },
			{ label: "Account created", meta: "Stellar", amount: "Done" },
			{ label: "Handle reserved", meta: "@ada", amount: "Done" },
			{ label: "Ready to receive", meta: "Any chain", amount: "Done" },
		],
	},
	arrive: {
		active: "Wallet",
		crumb: "Wallet / Incoming",
		title: "Money on the way",
		cardLabel: "Arriving now",
		value: "40.00",
		unit: "USDC",
		meta: ["From Base", "Bridging"],
		stats: [
			{ label: "In flight", value: "2" },
			{ label: "Settled today", value: "3" },
			{ label: "Avg time", value: "18s" },
		],
		listTitle: "Incoming",
		rows: [
			{ label: "From Base", meta: "Bridging", amount: "+ 40.00", tone: "in" },
			{ label: "From Solana", meta: "Bridging", amount: "+ 25.00", tone: "in" },
			{ label: "From Ada", meta: "Stellar", amount: "+ 12.00", tone: "in" },
			{ label: "From Ethereum", meta: "Settled", amount: "+ 80.00", tone: "in" },
			{ label: "From Polygon", meta: "Settled", amount: "+ 15.00", tone: "in" },
		],
	},
	earn: {
		active: "Home",
		crumb: "Account / Earning",
		title: "What your balance did",
		cardLabel: "Earning on",
		value: "1,284.60",
		unit: "USDC",
		meta: ["Held in BENJI", "Rate shown live"],
		stats: [
			{ label: "Today", value: "+ 0.11" },
			{ label: "This month", value: "+ 2.94" },
			{ label: "Held in", value: "BENJI" },
		],
		listTitle: "Yield",
		rows: [
			{ label: "Today", meta: "BENJI", amount: "+ 0.11", tone: "in" },
			{ label: "Yesterday", meta: "BENJI", amount: "+ 0.10", tone: "in" },
			{ label: "Two days ago", meta: "BENJI", amount: "+ 0.11", tone: "in" },
			{ label: "Last week", meta: "BENJI", amount: "+ 0.68", tone: "in" },
			{ label: "This month", meta: "BENJI", amount: "+ 2.94", tone: "in" },
		],
	},
	spend: {
		active: "Send",
		crumb: "Send / Confirm",
		title: "Send to @kofi",
		cardLabel: "Sending",
		value: "24.00",
		unit: "USDC",
		meta: ["To @kofi", "Redeemed at send"],
		stats: [
			{ label: "Fee", value: "0.00001" },
			{ label: "Arrives", value: "Instant" },
			{ label: "Still earning", value: "1,260.60" },
		],
		listTitle: "Summary",
		rows: [
			{ label: "Balance after", meta: "Still earning", amount: "1,260.60" },
			{ label: "Network fee", meta: "Stellar", amount: "0.00001" },
			{ label: "Redeemed from", meta: "BENJI", amount: "24.00" },
			{ label: "Arrives", meta: "@kofi", amount: "Instant" },
			{ label: "Reversible", meta: "On chain", amount: "No" },
		],
	},
}

/* The same rail the signed in app renders, so the screenshot is the product
   rather than a drawing of it. */
const RAIL_MAIN: [string, LucideIcon][] = [
	["Home", House],
	["Wallet", Wallet],
	["Send", ArrowUpRight],
	["Split", Split],
]
const RAIL_MORE: [string, LucideIcon][] = [
	["Leash", Link2],
	["Pledge", PieChart],
	["Activity", Activity],
]
const RAIL_FOOT: [string, LucideIcon][] = [
	["Settings", Settings],
	["Help", LifeBuoy],
]

const FRAME = { w: 1280, h: 800 }
const FRAME_COMPACT = { w: 880, h: 580 }

export default function ProductShot({
	view = "overview",
	compact = false,
}: {
	view?: View
	compact?: boolean
}) {
	const s = SCREENS[view]
	const box = useRef<HTMLDivElement>(null)
	const [scale, setScale] = useState(1)
	const size = compact ? FRAME_COMPACT : FRAME

	/* The frame is authored once at real desktop size and scaled to fit its
	   container, so every internal size stays honest instead of being
	   re-guessed at each breakpoint. */
	useLayoutEffect(() => {
		const el = box.current
		if (!el) return
		const measure = () => setScale(el.clientWidth / size.w)
		measure()
		const ro = new ResizeObserver(measure)
		ro.observe(el)
		return () => ro.disconnect()
	}, [size.w])
	const item = ([label, Icon]: [string, LucideIcon]) => (
		<span
			key={label}
			className={label === s.active ? styles.railItemActive : styles.railItem}
		>
			<Icon className={styles.railIcon} size={16} strokeWidth={1.75} />
			{label}
		</span>
	)

	return (
		<div
			ref={box}
			className={styles.fit}
			style={{ height: size.h * scale }}
			aria-hidden="true"
		>
		<div
			className={`${styles.frame} ${compact ? styles.compact : ""}`}
			style={{ transform: `scale(${scale})` }}
		>
			<aside className={styles.rail}>
				<span className={styles.railMark}>Rinde</span>
				<nav className={styles.railNav}>
					{RAIL_MAIN.map(item)}
					<span className={styles.railRule} />
					{RAIL_MORE.map(item)}
				</nav>
				<nav className={styles.railFoot}>{RAIL_FOOT.map(item)}</nav>
			</aside>

			<div className={styles.body}>
				<header className={styles.topbar}>
					<span className={styles.crumb}>{s.crumb}</span>
					<span className={styles.search}>Search or jump to</span>
					<span className={styles.chip}>Testnet</span>
					<span className={styles.avatar}>A</span>
				</header>

				<div className={styles.canvas}>
					<h3 className={styles.screenTitle}>{s.title}</h3>

					<div className={styles.balanceCard}>
						<div className={styles.balanceMain}>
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
						<div className={styles.statStrip}>
							{s.stats.map((st) => (
								<div key={st.label} className={styles.stat}>
									<span className={styles.statLabel}>{st.label}</span>
									<span className={`${styles.statValue} numeric`}>{st.value}</span>
								</div>
							))}
						</div>
					</div>

					<div className={styles.listCard}>
						<div className={styles.listHead}>
							<span>{s.listTitle}</span>
							<span className={styles.listLink}>View all</span>
						</div>
						{s.rows.map((r) => (
							<div key={r.label} className={styles.row}>
								<span
									className={`${styles.rowDot} ${
										r.tone === "out" ? styles.rowDotOut : ""
									}`}
								/>
								<span className={styles.rowLabel}>{r.label}</span>
								<span className={styles.rowMeta}>{r.meta}</span>
								<span className={`${styles.rowAmount} numeric`}>{r.amount}</span>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
		</div>
	)
}
