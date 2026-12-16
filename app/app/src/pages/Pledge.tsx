import { useState } from "react"
import { Lock } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import s from "../styles/app-page.module.css"
import Empty from "../components/app/Empty"

/* UX.md §7. Lock money against a goal, name a witness, set a deadline. The
   slash behaviour is spelled out before the money moves, not after. */

const STATUS_LABEL: Record<string, string> = {
	awaiting: "Awaiting witness",
	kept: "Kept",
	expired: "Expired",
}

function money(v: number) {
	return v.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export default function Pledge() {
	const { pledges, createPledge, balance } = useMockAccount()
	const [amount, setAmount] = useState("")
	const [goal, setGoal] = useState("")
	const [witness, setWitness] = useState("")
	const [deadline, setDeadline] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [gating, setGating] = useState(false)

	const value = Number(amount)

	function review(e: React.FormEvent) {
		e.preventDefault()
		const who = witness.trim().replace(/^@/, "")
		if (!goal.trim()) {
			setError("What are you pledging to do?")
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
		if (!who) {
			setError("Name a witness who can confirm it.")
			return
		}
		if (!deadline) {
			setError("Pick a deadline.")
			return
		}
		setError(null)
		setWitness(`@${who}`)
		setGating(true)
	}

	function confirm() {
		createPledge({
			amount: value,
			goal: goal.trim(),
			witness,
			deadline,
		})
		setGating(false)
		setAmount("")
		setGoal("")
		setWitness("")
		setDeadline("")
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="lock"
				title="Pledge"
				sub="Lock money against something you said you would do, and let someone you trust confirm it."
			/>

			<div className={s.cols}>
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>New pledge</h2>
					</div>

					{gating ? (
						<>
							<ul className={s.list}>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Goal</span>
									<span className={s.amount}>{goal}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Locked</span>
									<span className={`numeric ${s.amount}`}>${money(value)}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Witness</span>
									<span className={s.amount}>{witness}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Deadline</span>
									<span className={s.amount}>{deadline}</span>
								</li>
							</ul>
							<p className={s.cardNote}>
								${money(value)} moves into the pledge contract and leaves your
								spendable balance. If {witness} confirms by {deadline} it comes
								back to you. If the deadline passes with no confirmation, a keeper
								can release it after a grace period and you do not get it back.
							</p>
							<div style={{ marginTop: "var(--s-6)" }}>
								<PinGate
									action="Locking money asks for your PIN."
									onConfirm={confirm}
									onCancel={() => setGating(false)}
								/>
							</div>
						</>
					) : (
						<form className={s.form} onSubmit={review}>
							<div className={s.field}>
								<label className={s.label} htmlFor="pledge-goal">
									What you are pledging to do
								</label>
								<input
									id="pledge-goal"
									className="rinde-input"
									placeholder="Finish the course, run the race"
									value={goal}
									onChange={(e) => setGoal(e.target.value.slice(0, 70))}
								/>
							</div>
							<div className={s.fieldRow}>
								<div className={s.field}>
									<label className={s.label} htmlFor="pledge-amount">
										Amount to lock
									</label>
									<input
										id="pledge-amount"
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
									<label className={s.label} htmlFor="pledge-deadline">
										Deadline
									</label>
									<input
										id="pledge-deadline"
										className="rinde-input"
										type="date"
										value={deadline}
										onChange={(e) => setDeadline(e.target.value)}
									/>
								</div>
							</div>
							<div className={s.field}>
								<label className={s.label} htmlFor="pledge-witness">
									Witness
								</label>
								<input
									id="pledge-witness"
									className="rinde-input"
									placeholder="@handle"
									value={witness}
									onChange={(e) => setWitness(e.target.value)}
								/>
								<span className={s.hint}>
									They confirm whether you did it. They cannot take the money.
								</span>
							</div>
							{error ? <p className={s.error}>{error}</p> : null}
							<div className={s.actions}>
								<button type="submit" className="btn-primary">
									Review
								</button>
							</div>
						</form>
					)}
				</section>

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Your pledges</h2>
					</div>
					{pledges.length === 0 ? (
						<Empty icon={Lock} line="Nothing locked right now." />
					) : (
						<ul className={s.list}>
							{pledges.map((p) => (
								<li key={p.id} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{p.goal}</div>
										<div className={s.rowMeta}>
											Witness {p.witness} · by {p.deadline}
										</div>
									</div>
									<div className={s.rowRight}>
										<span className={`numeric ${s.amount}`}>${money(p.amount)}</span>
										<span
											className={`${s.pill} ${
												p.status === "kept"
													? s.pillLive
													: p.status === "expired"
														? s.pillWarn
														: ""
											}`}
										>
											{STATUS_LABEL[p.status]}
										</span>
									</div>
								</li>
							))}
						</ul>
					)}
				</section>
			</div>
		</div>
	)
}
