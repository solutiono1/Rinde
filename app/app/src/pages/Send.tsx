import { useState } from "react"
import { Link } from "react-router-dom"
import { CheckCircle2 } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import s from "../styles/app-page.module.css"

/* UX.md §4. Three steps: who and how much, confirm behind the PIN gate,
   then the reference. */

type Stage = "compose" | "confirm" | "done"

function money(v: number) {
	return v.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export default function Send() {
	const { balance, sendMoney } = useMockAccount()
	const [stage, setStage] = useState<Stage>("compose")
	const [to, setTo] = useState("")
	const [amount, setAmount] = useState("")
	const [note, setNote] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [txRef, setTxRef] = useState("")

	const value = Number(amount)
	const stepIndex = stage === "compose" ? 0 : stage === "confirm" ? 1 : 2

	function review(e: React.FormEvent) {
		e.preventDefault()
		const cleaned = to.trim().replace(/^@/, "")
		if (!cleaned) {
			setError("Who is this going to?")
			return
		}
		if (!Number.isFinite(value) || value <= 0) {
			setError("Enter an amount above zero.")
			return
		}
		if (value > balance) {
			setError(`That is more than your balance of $${money(balance)}.`)
			return
		}
		setError(null)
		setTo(`@${cleaned}`)
		setStage("confirm")
	}

	function confirm() {
		setTxRef(sendMoney(to, value, note.trim()))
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
				<div className={s.steps} aria-hidden="true">
					{["Details", "Confirm", "Sent"].map((label, i) => (
						<span
							key={label}
							className={`${s.step} ${i <= stepIndex ? s.stepDone : ""}`}
						/>
					))}
				</div>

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

						<div className={s.fieldRow}>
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
									onChange={(e) =>
										setAmount(e.target.value.replace(/[^0-9.]/g, ""))
									}
								/>
								<span className={s.hint}>${money(balance)} available</span>
							</div>
							<div className={s.field}>
								<label className={s.label} htmlFor="send-note">
									Note, optional
								</label>
								<input
									id="send-note"
									className="rinde-input"
									placeholder="Rent, lunch, anything"
									value={note}
									onChange={(e) => setNote(e.target.value.slice(0, 60))}
								/>
							</div>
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
						<ul className={s.list}>
							<li className={s.listRow}>
								<span className={s.rowLabel}>To</span>
								<span className={s.amount}>{to}</span>
							</li>
							<li className={s.listRow}>
								<span className={s.rowLabel}>Amount</span>
								<span className={`numeric ${s.amount}`}>${money(value)}</span>
							</li>
							{note.trim() ? (
								<li className={s.listRow}>
									<span className={s.rowLabel}>Note</span>
									<span className={s.amount}>{note.trim()}</span>
								</li>
							) : null}
						</ul>
						<p className={s.cardNote}>
							This redeems ${money(value)} from your earning balance as it sends.
							The rest of your balance keeps earning.
						</p>
						<div style={{ marginTop: "var(--s-6)" }}>
							<PinGate
								action="Moving money asks for your PIN every time."
								onConfirm={confirm}
								onCancel={() => setStage("compose")}
							/>
						</div>
					</>
				) : null}

				{stage === "done" ? (
					<>
						<p className={s.rowLabel}>
							<CheckCircle2
								size={18}
								strokeWidth={2}
								aria-hidden="true"
								style={{ verticalAlign: "-4px", marginRight: 8, color: "var(--accent)" }}
							/>
							Sent ${money(value)} to {to}
						</p>
						<p className={s.cardNote}>Reference</p>
						<p className={s.mono}>{txRef}</p>
						<div className={s.actions}>
							<Link to="/home" className="btn-primary">
								Back to home
							</Link>
							<button
								type="button"
								className="btn-link"
								onClick={() => {
									setStage("compose")
									setTo("")
									setAmount("")
									setNote("")
								}}
							>
								Send another
							</button>
						</div>
					</>
				) : null}
			</section>
		</div>
	)
}
