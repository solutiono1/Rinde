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
	Split,
	type LucideIcon,
} from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import Icon3D from "../components/ui/Icon3D"
import { MASK, money, usd } from "../lib/money"
import styles from "./Home.module.css"

const QUICK_ACTIONS: { to: string; label: string; icon: LucideIcon }[] = [
	{ to: "/arrive", label: "Add money", icon: Plus },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/earn", label: "Earn", icon: PiggyBank },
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
	} = useMockAccount()
	const showBalance = !hideAmounts

	if (balance === 0) {
		return (
			<div className={styles.empty}>
				<span className={styles.emptyArt}>
					<Icon3D name="wallet" size={96} />
				</span>
				<h1 className={styles.emptyTitle}>
					@{handle || "you"}, your balance is empty
				</h1>
				<p className={styles.emptySubtitle}>
					Bring in money from a friend, another chain, or a card. It starts
					earning the moment it lands.
				</p>
				<Link to="/signup/fund" className="btn-primary">
					Add money
				</Link>
			</div>
		)
	}

	/* Everything on this page is one centred column so the eye lands in the
	   same place on every card, the way Comparta and Pagor hold their grid. */
	return (
		<div className={styles.home}>
			<section className={styles.balanceCard}>
				<div className={styles.balanceTop}>
					<span className={styles.balanceLabel}>Total balance</span>
					<button
						type="button"
						className={styles.eye}
						onClick={toggleHideAmounts}
						aria-pressed={!showBalance}
						aria-label={showBalance ? "Hide balance" : "Show balance"}
						title={showBalance ? "Hide balance" : "Show balance"}
					>
						{showBalance ? (
							<Eye size={18} strokeWidth={1.75} aria-hidden="true" />
						) : (
							<EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
						)}
					</button>
				</div>

				<div
					className={`numeric ${styles.balanceAmount} ${
						showBalance ? "" : styles.masked
					}`}
				>
					{showBalance ? usd(balance) : MASK}
				</div>
				<p className={styles.balanceMeta}>
					Held for @{handle || "you"} on Stellar testnet.
				</p>

				<div className={styles.quickActions}>
					{QUICK_ACTIONS.map(({ to, label, icon: Icon }) => (
						<Link key={to} to={to} className={styles.actionTile}>
							<span className={styles.actionIcon}>
								<Icon size={18} strokeWidth={1.75} aria-hidden="true" />
							</span>
							<span>{label}</span>
						</Link>
					))}
				</div>
			</section>

			<section className={styles.earn} aria-labelledby="earn-heading">
				<div className={styles.earnHead}>
					<Icon3D name="3d-coin" size={56} />
					<div>
						<h2 id="earn-heading" className={styles.earnTitle}>
							Yield and earn
						</h2>
						<p className={styles.earnSub}>
							Your balance sits in BENJI, a tokenized money market fund.
						</p>
					</div>
					<span className={styles.earnApy}>
						{(earnApy * 100).toFixed(1)}%
						<span className={styles.earnApyNote}>indicative</span>
					</span>
				</div>

				<dl className={styles.earnStats}>
					<div className={styles.earnStat}>
						<dt>Held in BENJI</dt>
						<dd className={`numeric ${showBalance ? "" : styles.masked}`}>
							{showBalance ? usd(benjiAmount) : MASK}
						</dd>
					</div>
					<div className={styles.earnStat}>
						<dt>Share of balance</dt>
						<dd className="numeric">
							{balance > 0 ? Math.round((benjiAmount / balance) * 100) : 0}%
						</dd>
					</div>
					<div className={styles.earnStat}>
						<dt>Earned so far</dt>
						<dd className={`numeric ${showBalance ? "" : styles.masked}`}>
							{showBalance ? usd(earnedToDate) : MASK}
						</dd>
					</div>
				</dl>

				<p className={styles.earnNote}>
					Rates vary and are published by the fund, not by us. Spending redeems
					only what that payment needs, so the rest keeps working.
				</p>
				<div className={styles.earnLinks}>
					<Link to="/earn" className="btn-link">
						Open Earn
					</Link>
					<a href="/#custody" className="btn-link">
						How custody works
					</a>
				</div>
			</section>

			<section className={styles.activitySection}>
				<div className={styles.activityHead}>
					<h2 className={styles.activityHeading}>Activity</h2>
					<Link to="/wallet" className="btn-link">
						View all
					</Link>
				</div>

				{activity.length === 0 ? (
					<p className={styles.activityEmpty}>Nothing yet.</p>
				) : (
					<ul className={styles.activityList}>
						{activity.map((event) => {
							const incoming = event.amount >= 0
							return (
								<li key={event.id} className={styles.activityRow}>
									<span
										className={`${styles.activityIcon} ${
											incoming ? styles.activityIn : styles.activityOut
										}`}
									>
										{incoming ? (
											<ArrowDownLeft size={16} strokeWidth={2} aria-hidden="true" />
										) : (
											<ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
										)}
									</span>
									<div className={styles.activityText}>
										<div className={styles.activityLabel}>{event.label}</div>
										<div className={styles.activityMeta}>
											{ACTIVITY_LABELS[event.kind] ?? event.kind} · {event.date}
										</div>
									</div>
									<span
										className={`numeric ${
											incoming ? styles.amountPositive : styles.amountNegative
										} ${showBalance ? "" : styles.masked}`}
									>
										{showBalance
											? `${incoming ? "+" : "-"}$${money(Math.abs(event.amount))}`
											: MASK}
									</span>
								</li>
							)
						})}
					</ul>
				)}
			</section>
		</div>
	)
}
