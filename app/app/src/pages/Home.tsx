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
	HandCoins,
	Coins,
} from "lucide-react"
import { useAccount } from "../providers/AccountProvider"
import ActivityList from "../components/app/ActivityList"
import Unreachable from "../components/app/Unreachable"
import Icon3D from "../components/ui/Icon3D"
import { MASK, amount, fiat, round } from "../lib/money"
import { useRates } from "../providers/RatesProvider"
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
		money,
		balance,
		earning,
		cash,
		usdc,
		loan,
		refresh,
		hideAmounts,
		toggleHideAmounts,
		rate,
	} = useAccount()
	const { currency, fiatOf } = useRates()
	const show = !hideAmounts
	/* null when no price could be read. The headline falls back to XLM
	   rather than showing a zero that looks like an empty account. */
	const worth = fiatOf(balance, "XLM")
	const working = balance > 0 ? (earning / balance) * 100 : 0
	const owed = loan?.available ? Number(loan.debt) : 0
	const room = loan?.available ? Number(loan.borrowable) : 0

	if (money === "loading") {
		return (
			<div className={styles.empty} role="status">
				<p className={styles.emptySubtitle}>Reading your balance off Stellar.</p>
			</div>
		)
	}
	if (money === "unreadable") {
		return (
			<Unreachable
				line="Your balance could not be read just now. Your money has not moved."
				onRetry={() => void refresh()}
			/>
		)
	}
	if (balance === 0 && usdc === 0) {
		return (
			<div className={styles.empty}>
				<span className={styles.emptyArt}>
					<Icon3D name="wallet" size={64} />
				</span>
				<h1 className={styles.emptyTitle}>
					@{handle || "you"}, your balance is empty
				</h1>
				<p className={styles.emptySubtitle}>
					Anything that lands here starts earning straight away.
				</p>
				<div className={styles.emptyActions}>
					<Link to="/arrive" className="btn-primary">
						Add money
					</Link>
					<Link to="/receive" className="btn-secondary">
						Share your handle
					</Link>
				</div>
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

					{/* Money first, because that is the figure a person is
					    deciding with. The XLM underneath is what they
					    actually hold, and it is the line that stays true if
					    the market moves or the price cannot be read at
					    all. */}
					<p className={`numeric ${styles.bandAmount} ${show ? "" : styles.masked}`}>
						{!show ? (
							MASK
						) : worth === null ? (
							<>
								{round(balance)} <span className={styles.bandUnit}>XLM</span>
							</>
						) : (
							fiat(worth, currency)
						)}
					</p>

					{show && worth !== null ? (
						<p className={`numeric ${styles.bandUnder}`}>{round(balance)} XLM</p>
					) : null}

					<div className={styles.bandSplit}>
						<span className={styles.bandFigure}>
							<PiggyBank size={15} strokeWidth={1.75} aria-hidden="true" />
							<span className={show ? "numeric" : styles.masked}>
								{show ? amount(earning, "XLM") : MASK}
							</span>
							earning
						</span>
						<span className={styles.bandFigure}>
							<Receipt size={15} strokeWidth={1.75} aria-hidden="true" />
							<span className={show ? "numeric" : styles.masked}>
								{show ? amount(cash, "XLM") : MASK}
							</span>
							in cash
						</span>
						{usdc > 0 ? (
							<span className={styles.bandFigure}>
								<Coins size={15} strokeWidth={1.75} aria-hidden="true" />
								<span className={show ? "numeric" : styles.masked}>
									{show ? amount(usdc, "USDC") : MASK}
								</span>
								in dollars
							</span>
						) : null}
						{owed > 0 ? (
							<span className={styles.bandFigure}>
								<HandCoins size={15} strokeWidth={1.75} aria-hidden="true" />
								<span className={show ? "numeric" : styles.masked}>
									{show ? amount(owed, "USDC") : MASK}
								</span>
								owed
							</span>
						) : null}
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
							<dd className="numeric">
								{rate === null ? "Unknown" : `${(rate * 100).toFixed(1)}%`}
							</dd>
						</div>
						{loan?.available ? (
							<div>
								<dt>Can borrow</dt>
								<dd className={show ? "numeric" : styles.masked}>
									{show ? `${round(room)} USDC` : MASK}
								</dd>
							</div>
						) : null}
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

					<ActivityList limit={6} />
				</section>

				<section className={`${styles.card} ${styles.earn}`}>
					<div className={styles.cardHead}>
						<h2 className={styles.cardTitle}>Yield and earn</h2>
						<span className={styles.earnMark}>
							<Icon3D name="3d-coin" size={26} />
						</span>
					</div>
					<p className={styles.earnBody}>
						{loan?.available
							? "Your balance earns while it waits. Pay in USDC and Rinde borrows against it, so nothing is sold."
							: "Your balance earns while it waits. Spending takes out what the payment and its fees need."}
					</p>
					<dl className={styles.earnStats}>
						<div>
							<dt>Earning</dt>
							<dd className={show ? "numeric" : styles.masked}>
								{show ? amount(earning, "XLM") : MASK}
							</dd>
						</div>
					</dl>
					<p className={styles.earnNote}>
						Testnet money. The rate is the venue's, not ours.
					</p>
					<Link to="/earn" className="btn-secondary">
						Open Earn
					</Link>
				</section>
			</div>
		</div>
	)
}
