import { Link } from "react-router-dom"
import { useMockAccount } from "../providers/MockAccountProvider"
import styles from "./Home.module.css"

const QUICK_ACTIONS = [
	{ to: "/send", label: "Send", icon: "↗" },
	{ to: "/split", label: "Split", icon: "⑂" },
	{ to: "/leash", label: "Leash", icon: "⛓" },
	{ to: "/pledge", label: "Pledge", icon: "◈" },
	{ to: "/arrive", label: "Add money", icon: "+" },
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
	const { handle, balance, benjiAmount, isYielding, activity } =
		useMockAccount()

	if (balance === 0) {
		return (
			<div className={styles.empty}>
				<div className={styles.emptyCard}>
					<span className="testnet-tag">Testnet</span>
					<h1 className={styles.emptyTitle}>
						@{handle || "you"}, your balance is empty
					</h1>
					<p className={styles.emptySubtitle}>
						Bring in money from a friend, another chain, or a card. It
						starts earning the moment it lands.
					</p>
					<Link to="/signup/fund" className="btn-primary">
						Add money
					</Link>
				</div>
			</div>
		)
	}

	return (
		<div className={styles.home}>
			<section className={styles.balanceCard}>
				<div className={styles.balanceTop}>
					<span className={styles.balanceLabel}>@{handle}</span>
					{isYielding && (
						<span className={styles.yieldingBadge}>
							<span className={styles.yieldingDot} />
							Yielding
						</span>
					)}
				</div>
				<div className={styles.balanceAmount}>${balance.toFixed(2)}</div>
				<details className={styles.productiveDetail}>
					<summary>How this is earning</summary>
					<p>
						${benjiAmount.toFixed(2)} is held in BENJI, Franklin Templeton's
						tokenized money-market fund on Stellar, earning real yield every
						second. We redeem exactly what you need the instant you spend, and
						the rest keeps working.
					</p>
				</details>
			</section>

			<section className={styles.quickActions}>
				{QUICK_ACTIONS.map((action) => (
					<Link key={action.to} to={action.to} className={styles.actionTile}>
						<span className={styles.actionIcon}>{action.icon}</span>
						<span>{action.label}</span>
					</Link>
				))}
			</section>

			<section className={styles.activitySection}>
				<h2 className={styles.activityHeading}>Activity</h2>
				{activity.length === 0 ? (
					<p className={styles.activityEmpty}>Nothing yet.</p>
				) : (
					<ul className={styles.activityList}>
						{activity.map((event) => (
							<li key={event.id} className={styles.activityRow}>
								<div>
									<div className={styles.activityLabel}>{event.label}</div>
									<div className={styles.activityMeta}>
										{ACTIVITY_LABELS[event.kind] ?? event.kind} · {event.date}
									</div>
								</div>
								<span
									className={
										event.amount >= 0
											? styles.amountPositive
											: styles.amountNegative
									}
								>
									{event.amount >= 0 ? "+" : "−"}$
									{Math.abs(event.amount).toFixed(2)}
								</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	)
}
