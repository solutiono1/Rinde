import { useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import type { AssetCode } from "../lib/api"
import { useAccount, type SendResult } from "../providers/AccountProvider"
import PageHead from "../components/app/PageHead"
import PaymentReceipt from "../components/app/PaymentReceipt"
import PaymentTerms, { usePaymentAsset } from "../components/app/PaymentTerms"
import PinGate from "../components/app/PinGate"
import { amount as written } from "../lib/money"
import s from "../styles/app-page.module.css"

/* UX.md §4. Three steps: who and how much, what it will cost behind the PIN
   gate, then the receipt.

   Dollars first where there is something to borrow against, because that is
   the product: what you hold keeps earning and the loan is what leaves. */

type Stage = "compose" | "confirm" | "done"

export default function Send() {
	const { sendMoney } = useAccount()
	const [params] = useSearchParams()
	const { asset, setAsset, choices, available, refuse } = usePaymentAsset()
	const [stage, setStage] = useState<Stage>("compose")
	const [to, setTo] = useState(() => params.get("to") ?? "")
	const [amount, setAmount] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)
	const [result, setResult] = useState<SendResult | null>(null)

	const value = Number(amount)

	function review(e: React.FormEvent) {
		e.preventDefault()
		const cleaned = to.trim().replace(/^@/, "")
		if (!cleaned) {
			setError("Who is this going to?")
			return
		}
		const problem = refuse(value)
		if (problem) {
			setError(problem)
			return
		}
		setError(null)
		setRefusal(null)
		setTo(`@${cleaned}`)
		setStage("confirm")
	}

	async function confirm(pin: string) {
		setBusy(true)
		setRefusal(null)
		const said = await sendMoney({ to, amount: value, asset, pin })
		setBusy(false)
		if (said.state === "refused") {
			setRefusal(said.message)
			return
		}
		setResult(said)
		setStage("done")
	}

	return (
		<div className={`${s.page} ${s.pageNarrow}`}>
			<PageHead
				icon="at"
				title="Send"
				sub="Send to a handle. No address to paste, no chain to pick."
			/>

			<section className={s.card}>
				{stage === "compose" ? (
					<form className={s.form} onSubmit={review}>
						<div className={s.field}>
							<label className={s.label} htmlFor="send-to">
								To
							</label>
							<input
								id="send-to"
								className="rinde-input"
								placeholder="@handle"
								autoComplete="off"
								value={to}
								onChange={(e) => setTo(e.target.value)}
							/>
						</div>

						<div className={s.field}>
							<label className={s.label} htmlFor="send-amount">
								Amount
							</label>
							<input
								id="send-amount"
								className="rinde-input"
								inputMode="decimal"
								placeholder="0.00"
								value={amount}
								onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
							/>
							<span className={s.hint}>{available}</span>
							{choices.length > 1 ? (
								<div className={s.assetPick} role="group" aria-label="What to send">
									{choices.map((code: AssetCode) => (
										<button
											key={code}
											type="button"
											className={code === asset ? s.assetOn : s.assetOff}
											aria-pressed={code === asset}
											onClick={() => setAsset(code)}
										>
											{code}
										</button>
									))}
								</div>
							) : null}
						</div>

						{error ? <p className={s.error}>{error}</p> : null}

						<div className={s.actions}>
							<button type="submit" className="btn-primary">
								Review
							</button>
						</div>
					</form>
				) : null}

				{stage === "confirm" ? (
					<>
						<PaymentTerms to={to} value={value} asset={asset} />
						<div style={{ marginTop: "var(--s-6)" }}>
							<PinGate
								action="Moving money asks for your PIN every time."
								busy={busy}
								problem={refusal}
								onConfirm={confirm}
								onCancel={() => setStage("compose")}
							/>
						</div>
					</>
				) : null}

				{stage === "done" && result && result.state !== "refused" ? (
					<>
						<PaymentReceipt result={result} what={`${written(value, asset)} to ${to}`} />
						<div className={s.actions}>
							<Link to="/home" className="btn-primary">
								Back to home
							</Link>
							{result.state === "sent" ? (
								<button
									type="button"
									className="btn-link"
									onClick={() => {
										setStage("compose")
										setTo("")
										setAmount("")
										setResult(null)
									}}
								>
									Send another
								</button>
							) : null}
						</div>
					</>
				) : null}
			</section>
		</div>
	)
}
