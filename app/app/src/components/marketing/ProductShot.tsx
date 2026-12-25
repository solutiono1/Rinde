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
   proportions, used as the hero's product shot.
   Rendered rather than screenshotted so it stays crisp at any size and never
   drifts from the real UI.

   It is a copy of what /home actually is now: the dark band with the number
   and the ring panel inset at its right end, the action pill row under it,
   then two columns. The rail, the greeting, the jump to pill and the bell are
   the real AppShell and TopBar, down to the order of the entries. When the
   real screen changes, this file changes with it, or the landing page is
   advertising a product that no longer exists. */

type Row = { label: string; meta: string; amount: string; tone: "in" | "out" }

/* What a real testnet account showed on 2026-12-25, after paying @kofi 5 USDC
   it borrowed on the spot. The payment is on the ledger, and the README links
   to it. Nothing here is a projection. */
const SCREEN = {
	active: "Home",
	greeting: "Good morning, Amara",
	label: "Total balance",
	amount: "9,999.91 XLM",
	earning: "9,897.00 XLM",
	ready: "102.91 XLM",
	ringPct: 99,
	ringCaption: "Working",
	rate: "181.7%",
	borrow: "1,657.69 USDC",
	listTitle: "Recent activity",
	rows: [
		{ label: "Sent to @kofi", meta: "25 Dec", amount: "-5.00 USDC", tone: "out" },
		{ label: "Borrowed", meta: "25 Dec", amount: "+5.00 USDC", tone: "in" },
		{ label: "Put to work", meta: "25 Dec", amount: "-9,896.99 XLM", tone: "out" },
		{ label: "Received", meta: "25 Dec", amount: "+10,000.00 XLM", tone: "in" },
	] satisfies Row[],
	sideTitle: "Yield and earn",
	sideBody:
		"Your balance earns while it waits. Pay in USDC and Rinde borrows against it, so nothing is sold.",
	sideStats: [
		["Earning", "9,897.00 XLM"],
		["You owe", "5.00 USDC"],
	],
	sideCta: "Open Earn",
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
	["Help", LifeBuoy],
	["Settings", Settings],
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

export default function ProductShot() {
	const s = SCREEN
	const box = useRef<HTMLDivElement>(null)
	const [scale, setScale] = useState(1)
	const size = FRAME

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
				className={styles.frame}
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
							<span className={styles.bellDot}>1</span>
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
										<span className="numeric">{s.ready}</span> in cash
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
										<dt>Can borrow</dt>
										<dd className="numeric">{s.borrow}</dd>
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
												r.tone === "out" ? styles.down : styles.up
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
