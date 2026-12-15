import { Link } from "react-router-dom"
import {
	ArrowDownLeft,
	ArrowUpRight,
	Eye,
	EyeOff,
	Link2,
	PieChart,
	PiggyBank,
	Plus,
	Receipt,
	Rocket,
	Split,
	type LucideIcon,
} from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import Icon3D from "../components/ui/Icon3D"
import { MASK, money, usd } from "../lib/money"
import s from "../styles/app-page.module.css"
import styles from "./Home.module.css"

/* The dashboard shape both references land on: one wide band carrying the
   number and the state of it, a row of actions directly under it, then the
   page splits in two so the eye stops travelling down a single column.

   Measured on Haawi's own dashboard: the band is full width with a smaller
   panel inset at its right end holding a ring and two counts. Comparta puts
   its actions in one pill row under the balance and then runs two columns.
   This takes the band from one and the action row from the other. */

const ACTIONS: { to: string; label: string; icon: LucideIcon }[] = [
	{ to: "/arrive", label: "Add money", icon: Plus },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/receive", label: "Receive", icon: ArrowDownLeft },
	{ to: "/send-out", label: "Send out", icon: Rocket },
	{ to: "/split", label: "Split", icon: Split },
	{ to: "/leash", label: "Leash", icon: Link2 },
	{ to: "/pledge", label: "Pledge", icon: PieChart },
]

const ACTIVITY_LABELS: Record<string, string> = {
	arrive: "Arrived",
	send: "Sent",
	receive: "Received",
	split: "Split",
	leash: "Leash",
	pledge: "Pledge",
}

/** One proportion, one ring. The number inside is the whole message. */
function Ring({ pct }: { pct: number }) {
	const r = 30
	const c = 2 * Math.PI * r
	const on = Math.max(0, Math.min(100, pct))
	return (
		<svg
			className={styles.ring}
			viewBox="0 0 72 72"
			width="72"
			height="72"
			role="img"
			aria-label={`${Math.round(on)} percent of your balance is earning`}
		>
			<circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="6" />
			<circle
				cx="36"
				cy="36"
				r={r}
				fill="none"
				stroke="var(--accent-bright)"
				strokeWidth="6"
				strokeLinecap="round"
				strokeDasharray={`${(c * on) / 100} ${c}`}
				transform="rotate(-90 36 36)"
			/>
		</svg>
	)
}

export default function Home() {
	const {
		handle,
		balance,
		benjiAmount,
		activity,
		hideAmounts,
		toggleHideAmounts,
		earnApy,
		earnedToDate,
		simulateFunding,
	} = useMockAccount()
	const show = !hideAmounts
	const cash = Math.max(0, Math.round((balance - benjiAmount) * 100) / 100)
	const working = balance > 0 ? (benjiAmount / balance) * 100 : 0

	if (balance === 0) {
		return (
			<div className={styles.empty}>
				<span className={styles.emptyArt}>
					<Icon3D name="wallet" size={104} />
				</span>
				<h1 className={styles.emptyTitle}>
					@{handle || "you"}, your balance is empty
				</h1>
				<p className={styles.emptySubtitle}>
					Money from a friend, another chain or a card starts earning the
					moment it lands.
				</p>
				<div className={styles.emptyActions}>
					<Link to="/arrive" className="btn-primary">
						Add money
					</Link>
					<Link to="/receive" className="btn-secondary">
						Share your handle
					</Link>
				</div>
				<button type="button" className="btn-link" onClick={simulateFunding}>
					Fill with demo data <span className="testnet-tag">Testnet</span>
				</button>
			</div>
		)
	}

	return (
		<div className={styles.home}>
			{/* ------------------------------------------------------- band */}
			<section className={styles.band}>
				<div className={styles.bandMain}>
					<div className={styles.bandTop}>
						<span className={styles.bandLabel}>Total balance</span>
						<button
							type="button"
							className={styles.eye}
							onClick={toggleHideAmounts}
							aria-pressed={!show}
							aria-label={show ? "Hide balance" : "Show balance"}
						>
							{show ? (
								<Eye size={17} strokeWidth={1.75} aria-hidden="true" />
							) : (
								<EyeOff size={17} strokeWidth={1.75} aria-hidden="true" />
							)}
						</button>
					</div>

					<p className={`numeric ${styles.bandAmount} ${show ? "" : styles.masked}`}>
						{show ? usd(balance) : MASK}
					</p>

					<div className={styles.bandSplit}>
						<span className={styles.bandFigure}>
							<PiggyBank size={15} strokeWidth={1.75} aria-hidden="true" />
							<span className={show ? "numeric" : styles.masked}>
								{show ? usd(benjiAmount) : MASK}
							</span>
							earning
						</span>
						<span className={styles.bandFigure}>
							<Receipt size={15} strokeWidth={1.75} aria-hidden="true" />
							<span className={show ? "numeric" : styles.masked}>
								{show ? usd(cash) : MASK}
							</span>
							ready to spend
						</span>
					</div>
				</div>

				<div className={styles.bandPanel}>
					<div className={styles.ringWrap}>
						<Ring pct={working} />
						<span className={styles.ringText}>{Math.round(working)}%</span>
						<span className={styles.ringCaption}>Working</span>
					</div>
					<dl className={styles.panelStats}>
						<div>
							<dt>Rate</dt>
							<dd className="numeric">{(earnApy * 100).toFixed(1)}%</dd>
						</div>
						<div>
							<dt>Earned</dt>
							<dd className={show ? "numeric" : styles.masked}>
								{show ? usd(earnedToDate) : MASK}
							</dd>
						</div>
					</dl>
				</div>
			</section>

			{/* ----------------------------------------------------- actions */}
			<nav className={styles.actions} aria-label="Money">
				{ACTIONS.map(({ to, label, icon: Icon }) => (
					<Link key={to} to={to} className={styles.action}>
						<Icon size={16} strokeWidth={1.9} aria-hidden="true" />
						{label}
					</Link>
				))}
			</nav>

			{/* ---------------------------------------------------- two up */}
			<div className={`${s.cols} ${s.colsLead}`}>
				<section className={styles.card}>
					<div className={styles.cardHead}>
						<h2 className={styles.cardTitle}>Recent activity</h2>
						<Link to="/wallet" className="btn-link">
							View all
						</Link>
					</div>

					{activity.length === 0 ? (
						<div className={s.emptyState}>
							<span className={s.emptyIcon}>
								<Receipt size={22} strokeWidth={1.6} aria-hidden="true" />
							</span>
							<p className={s.emptyLine}>
								No activity yet. Once money moves it shows up here.
							</p>
						</div>
					) : (
						<ul className={styles.rows}>
							{activity.map((event) => {
								const incoming = event.amount >= 0
								return (
									<li key={event.id} className={styles.row}>
										<span
											className={`${styles.rowIcon} ${
												incoming ? styles.rowIn : styles.rowOut
											}`}
										>
											{incoming ? (
												<ArrowDownLeft size={16} strokeWidth={2} aria-hidden="true" />
											) : (
												<ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
											)}
										</span>
										<div className={styles.rowText}>
											<div className={styles.rowLabel}>{event.label}</div>
											<div className={styles.rowMeta}>
												{ACTIVITY_LABELS[event.kind] ?? event.kind} · {event.date}
											</div>
										</div>
										<span
											className={`numeric ${
												incoming ? styles.up : styles.down
											} ${show ? "" : styles.masked}`}
										>
											{show
												? `${incoming ? "+" : "-"}$${money(Math.abs(event.amount))}`
												: MASK}
										</span>
									</li>
								)
							})}
						</ul>
					)}
				</section>

				<section className={`${styles.card} ${styles.earn}`}>
					<div className={styles.cardHead}>
						<h2 className={styles.cardTitle}>Yield and earn</h2>
						<Icon3D name="3d-coin" size={44} />
					</div>
					<p className={styles.earnBody}>
						Your balance sits in a money market fund and earns while it waits.
						Spending redeems only what that payment needs.
					</p>
					<dl className={styles.earnStats}>
						<div>
							<dt>Earning</dt>
							<dd className={show ? "numeric" : styles.masked}>
								{show ? usd(benjiAmount) : MASK}
							</dd>
						</div>
						<div>
							<dt>Earned so far</dt>
							<dd className={show ? "numeric" : styles.masked}>
								{show ? usd(earnedToDate) : MASK}
							</dd>
						</div>
					</dl>
					<p className={styles.earnNote}>
						Rates move and are published by the fund, not by us.
					</p>
					<Link to="/earn" className="btn-secondary">
						Open Earn
					</Link>
				</section>
			</div>
		</div>
	)
}
