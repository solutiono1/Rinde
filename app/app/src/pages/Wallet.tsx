import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowUpRight, Banknote, Check, Coins, Copy, ExternalLink, Eye, EyeOff, Plus, Split as SplitIcon, type LucideIcon } from "lucide-react"
import { useAccount } from "../providers/AccountProvider"
import { api, type DoorFromServer } from "../lib/api"
import { ACCOUNT, MASK, amount, fiat, round } from "../lib/money"
import s from "../styles/app-page.module.css"
import w from "./Wallet.module.css"
import { useRates } from "../providers/RatesProvider"
import ActivityList from "../components/app/ActivityList"
import Empty from "../components/app/Empty"
import Unreachable from "../components/app/Unreachable"

/* UX.md §9, laid out the way OKX lays out an asset page: one total at the
   top, the four things you can do with it, then the assets themselves.
   Custodial by design, so this is not a manage your own keys screen. */

const ACTIONS: { to: string; label: string; icon: LucideIcon }[] = [
	{ to: "/arrive", label: "Add money", icon: Plus },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/arrive#cash-out", label: "Cash out", icon: Banknote },
	{ to: "/split", label: "Split", icon: SplitIcon },
]

type Tab = "assets" | "chains" | "activity"

const TABS: [Tab, string][] = [
	["assets", "Assets"],
	["chains", "Chains"],
	["activity", "Activity"],
]

export default function Wallet() {
	const {
		money,
		balance,
		earning,
		cash,
		usdc,
		loan,
		fundInfo,
		address,
		refresh,
		hideAmounts,
		toggleHideAmounts,
	} = useAccount()
	const [tab, setTab] = useState<Tab>("assets")
	const [copied, setCopied] = useState<string | null>(null)
	/* One address per chain, made and held by the server. */
	const [doors, setDoors] = useState<DoorFromServer[] | null>(null)
	const [doorsFailed, setDoorsFailed] = useState(false)

	useEffect(() => {
		if (tab !== "chains" || doors || doorsFailed) return
		api.doors().then(
			(said) => setDoors(said.doors),
			() => setDoorsFailed(true),
		)
	}, [tab, doors, doorsFailed])

	function copy(text: string) {
		navigator.clipboard?.writeText(text).then(
			() => {
				setCopied(text)
				window.setTimeout(() => setCopied(null), 1600)
			},
			() => setCopied(null),
		)
	}

	const { currency, fiatOf } = useRates()
	const worth = fiatOf(balance, "XLM")

	/* Money where there is a price, the asset where there is not, and a
	   debt keeps its minus sign either way. */
	function rowMoney(qty: number, asset: "XLM" | "USDC", owe: boolean) {
		const priced = fiatOf(qty, asset)
		const text = priced === null ? amount(qty, asset) : fiat(priced, currency)
		return owe ? `-${text}` : text
	}

	const owed = loan?.available ? Number(loan.debt) : 0
	const venue = fundInfo?.venues.find((entry) => entry.active)?.label ?? "Earning"
	/* The quantity travels, not a finished string, because each row is
	   written twice now: once as money and once as the asset. */
	const held = ([
		{ key: "earning", logo: "xlm", symbol: "XLM", name: `Earning in ${venue}`, qty: earning, asset: "XLM", owe: false, on: earning > 0 },
		{ key: "cash", logo: "xlm", symbol: "XLM", name: "Cash, for fees and small payments", qty: cash, asset: "XLM", owe: false, on: cash > 0 },
		{ key: "usdc", logo: "usdc", symbol: "USDC", name: "Test dollars", qty: usdc, asset: "USDC", owe: false, on: usdc > 0 },
		{ key: "owed", logo: "usdc", symbol: "USDC", name: "You owe", qty: owed, asset: "USDC", owe: true, on: owed > 0 },
	] as const).filter((entry) => entry.on)

	return (
		<div className={s.page}>
			{/* ------------------------------------------------------- total */}
			<section className={w.total}>
				<div className={w.totalTop}>
					<span className={w.totalLabel}>Total balance</span>
					<button
						type="button"
						className={w.eye}
						onClick={toggleHideAmounts}
						aria-pressed={hideAmounts}
						aria-label={hideAmounts ? "Show amounts" : "Hide amounts"}
					>
						{hideAmounts ? (
							<EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
						) : (
							<Eye size={18} strokeWidth={1.75} aria-hidden="true" />
						)}
					</button>
				</div>

				<div className={`numeric ${w.totalAmount} ${hideAmounts ? w.masked : ""}`}>
					{money !== "ready"
						? "Reading"
						: hideAmounts
							? MASK
							: worth !== null
								? fiat(worth, currency)
								: amount(balance, "XLM")}
				</div>

				{money === "ready" && !hideAmounts && worth !== null ? (
					<p className={`numeric ${w.totalUnder}`}>{round(balance)} XLM</p>
				) : null}

				<p className={w.totalMeta}>
					{money === "ready" && usdc > 0 && !hideAmounts
						? `and ${amount(usdc, "USDC")}. Testnet money.`
						: "Testnet money."}
				</p>

				<div className={w.actions}>
					{ACTIONS.map(({ to, label, icon: Icon }) => (
						<Link key={label} to={to} className={w.action}>
							<span className={w.actionIcon}>
								<Icon size={18} strokeWidth={1.75} aria-hidden="true" />
							</span>
							<span className={w.actionLabel}>{label}</span>
						</Link>
					))}
				</div>
			</section>

			{/* -------------------------------------------------------- tabs */}
			<div className={w.tabs} role="tablist" aria-label="Wallet view">
				{TABS.map(([id, label]) => (
					<button
						key={id}
						type="button"
						role="tab"
						aria-selected={tab === id}
						className={tab === id ? w.tabOn : w.tab}
						onClick={() => setTab(id)}
					>
						{label}
					</button>
				))}
			</div>

			{money === "unreadable" ? (
				<Unreachable
					line="Your balance could not be read just now. Your money has not moved."
					onRetry={() => void refresh()}
				/>
			) : null}

			{/* ------------------------------------------------------ assets */}
			{tab === "assets" && money === "ready" ? (
				<section className={s.card}>
					{held.length === 0 ? (
						<Empty icon={Coins} line="No assets yet." />
					) : (
						<ul className={w.assetList}>
							{held.map((a) => (
								<li key={a.key} className={w.assetRow}>
									<span className={w.coin}>
										<img src={`/img/coin/${a.logo}.svg`} alt="" width={32} height={32} />
									</span>
									<span className={w.assetText}>
										<span className={w.assetSymbol}>{a.symbol}</span>
										<span className={w.assetName}>{a.name}</span>
									</span>
									<span className={w.assetRight}>
										<span className={`numeric ${w.assetUnits}`}>
											{hideAmounts ? MASK : rowMoney(a.qty, a.asset, a.owe)}
										</span>
										{!hideAmounts && fiatOf(a.qty, a.asset) !== null ? (
											<span className={`numeric ${w.assetUnder}`}>
												{amount(a.qty, a.asset)}
											</span>
										) : null}
									</span>
								</li>
							))}
						</ul>
					)}
				</section>
			) : null}

			{/* ------------------------------------------------------ chains */}
			{tab === "chains" ? (
				<section className={s.card}>
					{doorsFailed ? (
						<Unreachable onRetry={() => setDoorsFailed(false)} />
					) : !doors ? (
						<p className={s.rowMeta}>Reading your addresses.</p>
					) : (
						<ul className={s.list}>
							{doors.map((door) => (
								<li key={door.chain} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{door.label}</div>
										<div className={s.rowMeta}>
											{door.chain === "stellar"
												? "Home chain. Your balance settles here."
												: door.crosses
													? `${door.asset} only. It crosses to Stellar.`
													: "Watched, but money cannot be moved off it yet."}
										</div>
										<div className={s.mono}>{door.address}</div>
									</div>
									<div className={s.rowRight}>
										<button
											type="button"
											className="btn-link"
											onClick={() => copy(door.address)}
										>
											{copied === door.address ? (
												<>
													<Check size={14} strokeWidth={2} aria-hidden="true" /> Copied
												</>
											) : (
												<>
													<Copy size={14} strokeWidth={2} aria-hidden="true" /> Copy
												</>
											)}
										</button>
									</div>
								</li>
							))}
						</ul>
					)}
					<p className={s.cardNote}>
						Rinde holds the keys to these. That is what custodial means.
					</p>
				</section>
			) : null}

			{/* ---------------------------------------------------- activity */}
			{tab === "activity" ? (
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Activity</h2>
						{address ? (
							<a
								className="btn-link"
								href={`${ACCOUNT}/${address}`}
								target="_blank"
								rel="noreferrer noopener"
							>
								Open in explorer
								<ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
							</a>
						) : null}
					</div>

					<ActivityList />
				</section>
			) : null}
		</div>
	)
}
