import { useState } from "react"
import { Link } from "react-router-dom"
import {
	ArrowDownLeft,
	ArrowUpRight,
	Banknote,
	Check,
	Copy,
	ExternalLink,
	Eye,
	EyeOff,
	Plus,
	Split as SplitIcon,
	type LucideIcon,
} from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import { MASK, money, units, usd } from "../lib/money"
import s from "../styles/app-page.module.css"
import w from "./Wallet.module.css"

/* UX.md §9, laid out the way OKX lays out an asset page: one total at the
   top, the four things you can do with it, then the assets themselves.
   Custodial by design, so this is not a manage your own keys screen. */

const EXPLORER = "https://stellar.expert/explorer/testnet/account"

const ACTIONS: { to: string; label: string; icon: LucideIcon }[] = [
	{ to: "/arrive", label: "Add money", icon: Plus },
	{ to: "/send", label: "Send", icon: ArrowUpRight },
	{ to: "/arrive#cash-out", label: "Cash out", icon: Banknote },
	{ to: "/split", label: "Split", icon: SplitIcon },
]

const KIND_LABEL: Record<string, string> = {
	arrive: "Arrived",
	send: "Sent",
	receive: "Received",
	split: "Split",
	leash: "Leash",
	pledge: "Pledge",
}

type Tab = "assets" | "chains" | "activity"

const TABS: [Tab, string][] = [
	["assets", "Assets"],
	["chains", "Chains"],
	["activity", "Activity"],
]

export default function Wallet() {
	const {
		balance,
		assets,
		chains,
		activity,
		hideAmounts,
		toggleHideAmounts,
		earnedToDate,
	} = useMockAccount()
	const [tab, setTab] = useState<Tab>("assets")
	const [copied, setCopied] = useState<string | null>(null)
	const stellar = chains.find((c) => c.name === "Stellar")

	function copy(address: string) {
		navigator.clipboard?.writeText(address).then(
			() => {
				setCopied(address)
				window.setTimeout(() => setCopied(null), 1600)
			},
			() => setCopied(null),
		)
	}

	const held = assets.filter((a) => a.units > 0)
	const pct = balance > 0 ? (earnedToDate / balance) * 100 : 0

	return (
		<div className={s.page}>
			{/* ------------------------------------------------------- total */}
			<section className={w.total}>
				<div className={w.totalTop}>
					<span className={w.totalLabel}>Total value</span>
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
					{hideAmounts ? MASK : usd(balance)}
				</div>

				<p className={w.totalMeta}>
					{earnedToDate > 0 ? (
						<>
							<span className={w.up}>
								+{hideAmounts ? MASK : usd(earnedToDate)} ({pct.toFixed(2)}%)
							</span>{" "}
							earned since you funded
						</>
					) : (
						"Nothing earning yet."
					)}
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

			{/* ------------------------------------------------------ assets */}
			{tab === "assets" ? (
				<section className={s.card}>
					{held.length === 0 ? (
						<p className={s.empty}>No assets yet. Add money to start.</p>
					) : (
						<ul className={w.assetList}>
							{held.map((a) => (
								<li key={a.symbol} className={w.assetRow}>
									<span className={w.coin}>
										{a.logo ? (
											<img src={`/img/coin/${a.logo}.svg`} alt="" width={32} height={32} />
										) : (
											<span className={w.coinText}>{a.symbol.slice(0, 1)}</span>
										)}
									</span>
									<span className={w.assetText}>
										<span className={w.assetSymbol}>{a.symbol}</span>
										<span className={w.assetName}>{a.name}</span>
									</span>
									<span className={w.assetRight}>
										<span className={`numeric ${w.assetUnits}`}>
											{hideAmounts ? MASK : units(a.units)}
										</span>
										<span className={`numeric ${w.assetValue}`}>
											{hideAmounts ? MASK : usd(a.units * a.price)}
										</span>
									</span>
									<span className={w.assetNote}>{a.note}</span>
								</li>
							))}
						</ul>
					)}
					<p className={s.cardNote}>
						The fee reserve sits outside your balance, so the total above is
						what you can actually spend.
					</p>
				</section>
			) : null}

			{/* ------------------------------------------------------ chains */}
			{tab === "chains" ? (
				<section className={s.card}>
					<ul className={s.list}>
						{chains.map((chain) => (
							<li key={chain.name} className={s.listRow}>
								<div>
									<div className={s.rowLabel}>{chain.name}</div>
									<div className={s.rowMeta}>{chain.note}</div>
									{chain.address ? (
										<div className={s.mono}>{chain.address}</div>
									) : null}
								</div>
								<div className={s.rowRight}>
									<span
										className={`${s.pill} ${chain.status === "live" ? s.pillLive : ""}`}
									>
										{chain.status === "live" ? "Live" : "Not yet"}
									</span>
									{chain.address ? (
										<button
											type="button"
											className="btn-link"
											onClick={() => copy(chain.address as string)}
										>
											{copied === chain.address ? (
												<>
													<Check size={14} strokeWidth={2} aria-hidden="true" /> Copied
												</>
											) : (
												<>
													<Copy size={14} strokeWidth={2} aria-hidden="true" /> Copy
												</>
											)}
										</button>
									) : null}
								</div>
							</li>
						))}
					</ul>
					<p className={s.cardNote}>
						Rinde holds the keys for these addresses. That is what custodial
						means, and the custody page says how the keys are split. Balances
						here are testnet funds.
					</p>
				</section>
			) : null}

			{/* ---------------------------------------------------- activity */}
			{tab === "activity" ? (
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Activity</h2>
						{stellar?.address ? (
							<a
								className="btn-link"
								href={`${EXPLORER}/${stellar.address}`}
								target="_blank"
								rel="noreferrer noopener"
							>
								Open in explorer
								<ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
							</a>
						) : null}
					</div>

					{activity.length === 0 ? (
						<p className={s.empty}>Nothing yet.</p>
					) : (
						<ul className={s.list}>
							{activity.map((e) => {
								const incoming = e.amount >= 0
								return (
									<li key={e.id} className={w.eventRow}>
										<span
											className={`${w.eventIcon} ${incoming ? w.in : w.out}`}
										>
											{incoming ? (
												<ArrowDownLeft size={16} strokeWidth={2} aria-hidden="true" />
											) : (
												<ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
											)}
										</span>
										<div className={w.eventText}>
											<div className={s.rowLabel}>{e.label}</div>
											<div className={s.rowMeta}>
												{KIND_LABEL[e.kind] ?? e.kind} · {e.date}
											</div>
											<div className={s.mono}>{e.txRef}</div>
										</div>
										<span className={`numeric ${s.amount}`}>
											{hideAmounts
												? MASK
												: `${incoming ? "+" : "-"}$${money(Math.abs(e.amount))}`}
										</span>
									</li>
								)
							})}
						</ul>
					)}
				</section>
			) : null}
		</div>
	)
}
