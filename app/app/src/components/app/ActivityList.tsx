import { ArrowDownLeft, ArrowUpRight, Receipt } from "lucide-react"
import { describe, when } from "../../lib/activity"
import type { ActivityRow } from "../../lib/api"
import { MASK, TX, amount } from "../../lib/money"
import { useAccount } from "../../providers/AccountProvider"
import Empty from "./Empty"
import s from "../../styles/app-page.module.css"
import w from "../../pages/Wallet.module.css"

/** The history, off the ledger. Every row opens the transaction it came from. */
export default function ActivityList({ limit }: { limit?: number }) {
	const { activity, hideAmounts } = useAccount()

	if (activity === null) return <p className={s.rowMeta}>Reading the ledger.</p>
	if (activity.length === 0) return <Empty icon={Receipt} line="Nothing yet." />

	return (
		<ul className={s.list}>
			{activity.slice(0, limit).map((row: ActivityRow) => {
				const incoming = row.direction === "in"
				const Icon = incoming ? ArrowDownLeft : ArrowUpRight
				return (
					<li key={row.id} className={w.eventRow}>
						<span className={`${w.eventIcon} ${incoming ? w.in : w.out}`}>
							<Icon size={16} strokeWidth={2} aria-hidden="true" />
						</span>
						<div className={w.eventText}>
							<div className={s.rowLabel}>{describe(row)}</div>
							<div className={s.rowMeta}>
								{when(row.at)} ·{" "}
								<a href={`${TX}/${row.hash}`} target="_blank" rel="noreferrer noopener">
									{row.hash.slice(0, 8)}
								</a>
							</div>
						</div>
						<span className={`numeric ${s.amount}`}>
							{hideAmounts
								? MASK
								: `${incoming ? "+" : "-"}${amount(Number(row.amount), row.asset)}`}
						</span>
					</li>
				)
			})}
		</ul>
	)
}
