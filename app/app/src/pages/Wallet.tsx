import { useState } from "react"
import { Check, Copy, ExternalLink } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import s from "../styles/app-page.module.css"

/* UX.md §9. Read only detail for the user who wants to drill in. This is
   custodial by design, so it is not a manage your own keys screen. */

const EXPLORER = "https://stellar.expert/explorer/testnet/account"

const KIND_LABEL: Record<string, string> = {
	arrive: "Arrived",
	send: "Sent",
	receive: "Received",
	split: "Split",
	leash: "Leash",
	pledge: "Pledge",
}

function money(v: number) {
	return v.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export default function Wallet() {
	const { balance, benjiAmount, chains, activity } = useMockAccount()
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

	return (
		<div className={s.page}>
			<PageHead
				icon="wallet"
				title="Wallet"
				sub="Where your balance actually sits, and the addresses Rinde manages for you."
			/>

			<section className={`${s.card} ${s.cardTint}`}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Balance</h2>
					<span className={`${s.pill} ${s.pillLive}`}>Stellar testnet</span>
				</div>
				<ul className={s.list}>
					<li className={s.listRow}>
						<div>
							<div className={s.rowLabel}>Spendable</div>
							<div className={s.rowMeta}>Available to send right now.</div>
						</div>
						<span className={`numeric ${s.amount}`}>${money(balance)}</span>
					</li>
					<li className={s.listRow}>
						<div>
							<div className={s.rowLabel}>Held in BENJI</div>
							<div className={s.rowMeta}>
								A tokenized money market fund. Redeemed only when you spend.
							</div>
						</div>
						<span className={`numeric ${s.amount}`}>${money(benjiAmount)}</span>
					</li>
				</ul>
			</section>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Chains</h2>
				</div>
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
					means, and the custody page says how the keys are split.
				</p>
			</section>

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
						{activity.map((e) => (
							<li key={e.id} className={s.listRow}>
								<div>
									<div className={s.rowLabel}>{e.label}</div>
									<div className={s.rowMeta}>
										{KIND_LABEL[e.kind] ?? e.kind} · {e.date}
									</div>
									<div className={s.mono}>{e.txRef}</div>
								</div>
								<span className={`numeric ${s.amount}`}>
									{e.amount >= 0 ? "+" : "-"}${money(Math.abs(e.amount))}
								</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	)
}
