import { AlertTriangle, CheckCircle2 } from "lucide-react"
import { TX, amount } from "../../lib/money"
import type { SendResult } from "../../providers/AccountProvider"
import s from "../../styles/app-page.module.css"

/**
 * What happened, once it has.
 *
 * Two endings, and they must not look alike. One is on the ledger. The other
 * is a payment nobody can vouch for yet, and offering to send it again there
 * is how somebody pays twice.
 */
export default function PaymentReceipt({
	result,
	what,
}: {
	result: Exclude<SendResult, { state: "refused" }>
	/** "5.00 USDC to @jules" */
	what: string
}) {
	const sent = result.state === "sent"
	const Icon = sent ? CheckCircle2 : AlertTriangle
	const cleared = result.state === "sent" ? result : null

	return (
		<div role="status">
			<p className={s.rowLabel}>
				<Icon
					size={18}
					strokeWidth={2}
					aria-hidden="true"
					style={{
						verticalAlign: "-4px",
						marginRight: 8,
						color: sent ? "var(--accent)" : "var(--ink-muted)",
					}}
				/>
				{sent ? `Sent ${what}` : `Not confirmed yet: ${what}`}
			</p>
			{result.state === "unconfirmed" ? (
				<p className={s.cardNote}>
					{result.message} Do not send it again until you have checked your activity
					in Wallet. Give it two minutes: if it is not there by then, it did not go.
				</p>
			) : null}
			{cleared?.borrowed ? (
				<p className={s.cardNote}>
					You borrowed {amount(Number(cleared.borrowed), "USDC")} for this. It gathers
					interest until you pay it back on Earn.
				</p>
			) : null}
			{cleared?.redeemed ? (
				<p className={s.cardNote}>
					{amount(Number(cleared.redeemed), "XLM")} came out of what was earning.
				</p>
			) : null}
			{result.hash ? (
				<>
					<p className={s.cardNote}>Transaction</p>
					<p className={s.mono}>
						<a href={`${TX}/${result.hash}`} target="_blank" rel="noreferrer noopener">
							{result.hash}
						</a>
					</p>
				</>
			) : null}
		</div>
	)
}
