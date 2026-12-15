import { useLayoutEffect, useRef, useState } from "react"
import {
	ArrowDownLeft,
	ArrowUpRight,
	Bell,
	Eye,
	House,
	LifeBuoy,
	Link2,
	PieChart,
	PiggyBank,
	Plus,
	Receipt,
	Rocket,
	Search,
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

   It is a copy of what /home actually is now: the dark band with the number
   and the ring panel inset at its right end, the action pill row under it,
   then two columns. The rail, the greeting, the jump to pill and the bell are
   the real AppShell and TopBar, down to the order of the entries. When the
   real screen changes, this file changes with it, or the landing page is
   advertising a product that no longer exists.

   Each feature tab shows a different state of that one screen, so the band
   reads as one product rather than four pictures of the same thing. */

export type View = "overview" | "signup" | "arrive" | "earn" | "spend"

type Row = { label: string; meta: string; amount: string; tone?: "in" | "out" }

type Screen = {
	active: string
	greeting: string
	label: string
	amount: string
	earning: string
	ready: string
	ringPct: number
	ringCaption: string
	rate: string
	earned: string
	listTitle: string
	rows: Row[]
	sideTitle: string
	sideBody: string
	sideStats: [string, string][]
	sideCta: string
}

const SCREENS: Record<View, Screen> = {
	overview: {
		active: "Home",
		greeting: "Good evening, Ada",
		label: "Total balance",
		amount: "$1,284.60",
		earning: "$1,284.60",
		ready: "$0.00",
		ringPct: 100,
		ringCaption: "Working",
		rate: "4.2%",
		earned: "$2.94",
		listTitle: "Recent activity",
		rows: [
			{ label: "From @kofi", meta: "Received · Today", amount: "+$12.00", tone: "in" },
			{ label: "Lunch, three ways", meta: "Split · Today", amount: "-$4.50", tone: "out" },
			{ label: "Arrived from Base", meta: "Arrived · Yesterday", amount: "+$40.00", tone: "in" },
			{ label: "To @nadia", meta: "Sent · Yesterday", amount: "-$24.00", tone: "out" },
		],
		sideTitle: "Yield and earn",
		sideBody:
			"Your balance sits in BENJI, a tokenized money market fund. Spending redeems only what that payment needs.",
		sideStats: [
			["Held in BENJI", "$1,284.60"],
			["Earned so far", "$2.94"],
		],
		sideCta: "Open Earn",
	},
	signup: {
		active: "Home",
		greeting: "Good evening, Ada",
		label: "Total balance",
		amount: "$0.00",
		earning: "$0.00",
		ready: "$0.00",
		ringPct: 0,
		ringCaption: "Working",
		rate: "4.2%",
		earned: "$0.00",
		listTitle: "Recent activity",
		rows: [
			{ label: "Email confirmed", meta: "Sign in", amount: "Done" },
			{ label: "Handle claimed", meta: "@ada", amount: "Done" },
			{ label: "PIN set", meta: "Money gate", amount: "Done" },
			{ label: "Account created", meta: "Stellar", amount: "Done" },
		],
		sideTitle: "Your handle",
		sideBody:
			"People send to @ada. No address to copy, no seed phrase to keep, and nothing to install.",
		sideStats: [
			["Handle", "@ada"],
			["Keys you hold", "0"],
		],
		sideCta: "Share your handle",
	},
	arrive: {
		active: "Wallet",
		greeting: "Good evening, Ada",
		label: "Total balance",
		amount: "$1,324.60",
		earning: "$1,284.60",
		ready: "$40.00",
		ringPct: 97,
		ringCaption: "Working",
		rate: "4.2%",
		earned: "$2.94",
		listTitle: "Incoming",
		rows: [
			{ label: "From Base", meta: "Bridging · 12s", amount: "+$40.00", tone: "in" },
			{ label: "From Solana", meta: "Bridging · 20s", amount: "+$25.00", tone: "in" },
			{ label: "From Ethereum", meta: "Arrived · Today", amount: "+$80.00", tone: "in" },
			{ label: "From Polygon", meta: "Arrived · Today", amount: "+$15.00", tone: "in" },
		],
		sideTitle: "Coming from another chain",
		sideBody:
			"Send USDC from Solana, Base, Ethereum or Polygon. It lands on Stellar and starts earning the moment it does.",
		sideStats: [
			["In flight", "2"],
			["Average time", "18s"],
		],
		sideCta: "Open Arrive",
	},
	earn: {
		active: "Earn",
		greeting: "Good evening, Ada",
		label: "Total balance",
		amount: "$1,284.60",
		earning: "$1,284.60",
		ready: "$0.00",
		ringPct: 100,
		ringCaption: "Working",
		rate: "4.2%",
		earned: "$2.94",
		listTitle: "Earnings",
		rows: [
			{ label: "Today", meta: "BENJI", amount: "+$0.11", tone: "in" },
			{ label: "Yesterday", meta: "BENJI", amount: "+$0.10", tone: "in" },
			{ label: "This week", meta: "BENJI", amount: "+$0.68", tone: "in" },
			{ label: "This month", meta: "BENJI", amount: "+$2.94", tone: "in" },
		],
		sideTitle: "Yield and earn",
		sideBody:
			"The rate is published by the fund, not by us. Nothing is locked up, and spending never waits on a withdrawal.",
		sideStats: [
			["Rate today", "4.2%"],
			["Earned so far", "$2.94"],
		],
		sideCta: "Open Earn",
	},
	spend: {
		active: "Send",
		greeting: "Good evening, Ada",
		label: "Total balance",
		amount: "$1,260.60",
		earning: "$1,260.60",
		ready: "$0.00",
		ringPct: 100,
		ringCaption: "Working",
		rate: "4.2%",
		earned: "$2.94",
		listTitle: "Sending to @nadia",
		rows: [
			{ label: "Amount", meta: "USDC", amount: "$24.00" },
			{ label: "Network fee", meta: "Stellar", amount: "$0.00001" },
			{ label: "Redeemed from", meta: "BENJI", amount: "$24.00" },
			{ label: "Arrives", meta: "Stellar", amount: "Instant" },
		],
		sideTitle: "What it costs you",
		sideBody:
			"Only the amount leaves the fund. The rest keeps earning while the payment settles.",
		sideStats: [
			["Still earning", "$1,260.60"],
			["Arrives in", "5s"],
		],
		sideCta: "Open Send",
	},
}

/* The same rail the signed in app renders, in the same order, so the shot is
   the product rather than a drawing of it. */
const RAIL_MAIN: [string, LucideIcon][] = [
	["Home", House],
	["Wallet", Wallet],
	["Earn", PiggyBank],
	["Send", ArrowUpRight],
	["Split", Split],
]
const RAIL_MORE: [string, LucideIcon][] = [
	["Send out", Rocket],
	["Leash", Link2],
	["Pledge", PieChart],
]
const RAIL_FOOT: [string, LucideIcon][] = [
	["Settings", Settings],
	["Contracts", LifeBuoy],
]

/* The real Home action row, same labels, same order. */
const ACTIONS: [string, LucideIcon][] = [
	["Add money", Plus],
	["Send", ArrowUpRight],
	["Receive", ArrowDownLeft],
	["Send out", Rocket],
	["Split", Split],
	["Leash", Link2],
]

const FRAME = { w: 1280, h: 800 }
const FRAME_COMPACT = { w: 880, h: 580 }

/** Same geometry as Home's ring, drawn a little smaller for the shot. */
function Ring({ pct }: { pct: number }) {
	const r = 32
	const c = 2 * Math.PI * r
	const on = Math.max(0, Math.min(100, pct))
	return (
		<svg className={styles.ring} viewBox="0 0 78 78" width="78" height="78">
			<circle cx="39" cy="39" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="5" />
			<circle
				cx="39"
				cy="39"
				r={r}
				fill="none"
				stroke="var(--accent-bright)"
				strokeWidth="5"
				strokeLinecap="round"
				strokeDasharray={`${(c * on) / 100} ${c}`}
				transform="rotate(-90 39 39)"
			/>
		</svg>
	)
}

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
						<span className={styles.greet}>{s.greeting}</span>
						<span className={styles.search}>
							<Search size={15} strokeWidth={1.75} />
							<span className={styles.searchLabel}>Jump to</span>
							<span className={styles.kbd}>⌘K</span>
						</span>
						<span className={styles.bell}>
							<Bell size={17} strokeWidth={1.75} />
							<span className={styles.bellDot}>2</span>
						</span>
						<span className={styles.avatar}>A</span>
					</header>

					<div className={styles.canvas}>
						{/* ------------------------------------------------------ band */}
						<div className={styles.band}>
							<div className={styles.bandMain}>
								<div className={styles.bandTop}>
									<span className={styles.bandLabel}>{s.label}</span>
									<span className={styles.eye}>
										<Eye size={15} strokeWidth={1.75} />
									</span>
								</div>
								<span className={`${styles.bandAmount} numeric`}>{s.amount}</span>
								<div className={styles.bandSplit}>
									<span className={styles.bandFigure}>
										<PiggyBank size={14} strokeWidth={1.75} />
										<span className="numeric">{s.earning}</span> earning
									</span>
									<span className={styles.bandFigure}>
										<Receipt size={14} strokeWidth={1.75} />
										<span className="numeric">{s.ready}</span> ready to spend
									</span>
								</div>
							</div>

							<div className={styles.bandPanel}>
								<div className={styles.ringWrap}>
									<Ring pct={s.ringPct} />
									<span className={styles.ringText}>{s.ringPct}%</span>
									<span className={styles.ringCaption}>{s.ringCaption}</span>
								</div>
								<dl className={styles.panelStats}>
									<div>
										<dt>Rate</dt>
										<dd className="numeric">{s.rate}</dd>
									</div>
									<div>
										<dt>Earned</dt>
										<dd className="numeric">{s.earned}</dd>
									</div>
								</dl>
							</div>
						</div>

						{/* --------------------------------------------------- actions */}
						<div className={styles.actions}>
							{ACTIONS.map(([label, Icon]) => (
								<span key={label} className={styles.action}>
									<Icon size={15} strokeWidth={1.9} />
									{label}
								</span>
							))}
						</div>

						{/* ---------------------------------------------------- two up */}
						<div className={styles.cols}>
							<div className={styles.listCard}>
								<div className={styles.listHead}>
									<span>{s.listTitle}</span>
									<span className={styles.listLink}>View all</span>
								</div>
								{s.rows.map((r) => (
									<div key={r.label} className={styles.row}>
										<span
											className={`${styles.rowIcon} ${
												r.tone === "out" ? styles.rowOut : styles.rowIn
											}`}
										>
											{r.tone === "out" ? (
												<ArrowUpRight size={14} strokeWidth={2} />
											) : (
												<ArrowDownLeft size={14} strokeWidth={2} />
											)}
										</span>
										<span className={styles.rowText}>
											<span className={styles.rowLabel}>{r.label}</span>
											<span className={styles.rowMeta}>{r.meta}</span>
										</span>
										<span
											className={`${styles.rowAmount} numeric ${
												r.tone === "out" ? styles.down : r.tone === "in" ? styles.up : ""
											}`}
										>
											{r.amount}
										</span>
									</div>
								))}
							</div>

							<div className={styles.sideCard}>
								<span className={styles.sideTitle}>{s.sideTitle}</span>
								<p className={styles.sideBody}>{s.sideBody}</p>
								<dl className={styles.sideStats}>
									{s.sideStats.map(([dt, dd]) => (
										<div key={dt}>
											<dt>{dt}</dt>
											<dd className="numeric">{dd}</dd>
										</div>
									))}
								</dl>
								<span className={styles.sideCta}>{s.sideCta}</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	)
}
