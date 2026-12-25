import { useState } from "react"
import type { AssetCode } from "../../lib/api"
import { amount } from "../../lib/money"
import { useAccount } from "../../providers/AccountProvider"
import s from "../../styles/app-page.module.css"

/**
 * What a payment can be made in, and how much of it there is.
 *
 * USDC first when the balance can be borrowed against. The person can still
 * pick XLM, which takes money out of what is earning instead.
 */
export function usePaymentAsset() {
	const { loan, usdc, balance } = useAccount()
	const [picked, setAsset] = useState<AssetCode | null>(null)

	const room = loan?.available ? Number(loan.borrowable) : 0
	const dollars = usdc + room
	const choices: AssetCode[] = dollars > 0 ? ["USDC", "XLM"] : ["XLM"]
	const asset = picked && choices.includes(picked) ? picked : choices[0]!

	const available =
		asset === "XLM"
			? `${amount(balance, "XLM")} in your balance`
			: usdc > 0
				? `${amount(usdc, "USDC")} in cash, ${amount(room, "USDC")} more to borrow`
				: `${amount(room, "USDC")} to borrow against your balance`

	/** Why this amount cannot be sent, or null when it can be tried. */
	function refuse(value: number): string | null {
		if (!Number.isFinite(value) || value <= 0) return "Enter an amount above zero."
		if (asset === "XLM" && value > balance) {
			return `That is more than your balance of ${amount(balance, "XLM")}.`
		}
		if (asset === "USDC" && value > dollars) {
			return `The most you can send is ${amount(dollars, "USDC")}.`
		}
		return null
	}

	return { asset, setAsset, choices, available, refuse }
}

/**
 * What is about to happen, before the PIN.
 *
 * A loan is a loan whatever the button says, so when a payment draws one, the
 * amount, the rate, what will be owed and what can go wrong are all here,
 * above the place where somebody agrees to it.
 */
export default function PaymentTerms({
	to,
	value,
	asset,
	memo,
}: {
	to: string
	value: number
	asset: AssetCode
	memo?: string
}) {
	const { loan, usdc } = useAccount()
	const open = loan?.available ? loan : null
	const borrows = asset === "USDC" ? Math.max(0, value - usdc) : 0
	const owed = open ? Number(open.debt) + borrows : 0
	const share = open && Number(open.collateral) > 0 ? owed / Number(open.collateral) : 0

	return (
		<>
			<ul className={s.list}>
				<Row label="To" value={to} />
				<Row label="Amount" value={amount(value, asset)} />
				{memo ? <Row label="Memo" value={memo} /> : null}
				{borrows > 0 && open ? (
					<>
						{borrows < value ? (
							<Row label="From your USDC" value={amount(value - borrows, "USDC")} />
						) : null}
						<Row label="You borrow" value={amount(borrows, "USDC")} />
						<Row label="Interest now" value={`${(open.rateBps / 100).toFixed(2)}% a year`} />
						<Row
							label="You will owe"
							value={`${amount(owed, "USDC")}, ${(share * 100).toFixed(1)}% of a ${(
								open.maxLtv * 100
							).toFixed(0)}% limit`}
						/>
					</>
				) : null}
			</ul>
			<p className={s.cardNote}>
				{borrows > 0
					? "This is a loan. Your XLM stays put and keeps earning as security for it. Interest moves and adds up until you pay it back. If XLM falls far enough, the lending pool can sell some of yours to cover what you owe."
					: asset === "USDC"
						? "This comes out of the USDC you hold. Nothing is borrowed."
						: "Paid from cash first. If that is not enough, Rinde takes the rest out of what is earning, with up to 100 XLM extra held for network fees. What the fees do not use goes back to earning."}
			</p>
		</>
	)
}

function Row({ label, value }: { label: string; value: string }) {
	return (
		<li className={s.listRow}>
			<span className={s.rowLabel}>{label}</span>
			<span className={s.amount} style={{ overflowWrap: "anywhere" }}>
				{value}
			</span>
		</li>
	)
}
