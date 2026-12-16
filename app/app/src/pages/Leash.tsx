import { useState } from "react"
import { Link2 } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import s from "../styles/app-page.module.css"
import Empty from "../components/app/Empty"

/* UX.md §6. A capped, revocable allowance. Under the hood this is a token
   approve through the rinde-leash contract, so the UI says what the holder
   can spend, until when, and that it can be pulled back at any time. */

function money(v: number) {
	return v.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export default function Leash() {
	const { leashes, createLeash, balance } = useMockAccount()
	const [holder, setHolder] = useState("")
	const [cap, setCap] = useState("")
	const [expires, setExpires] = useState("")
	const [purpose, setPurpose] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [gating, setGating] = useState(false)

	const value = Number(cap)

	function review(e: React.FormEvent) {
		e.preventDefault()
		const who = holder.trim().replace(/^@/, "")
		if (!who) {
			setError("Who is the allowance for?")
			return
		}
		if (!Number.isFinite(value) || value <= 0) {
			setError("Set a cap above zero.")
			return
		}
		if (value > balance) {
			setError(`You only have $${money(balance)} to back this.`)
			return
		}
		if (!expires) {
			setError("Pick a date it stops.")
			return
		}
		setError(null)
		setHolder(`@${who}`)
		setGating(true)
	}

	function confirm() {
		createLeash({
			holder,
			cap: value,
			expires,
			purpose: purpose.trim() || "No label",
		})
		setGating(false)
		setHolder("")
		setCap("")
		setExpires("")
		setPurpose("")
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="link"
				title="Leash"
				sub="Let a person, an app or an agent spend up to a limit. Nothing more, and you can pull it back whenever you want."
			/>

			<div className={s.cols}>
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>New leash</h2>
					</div>

					{gating ? (
						<>
							<ul className={s.list}>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Holder</span>
									<span className={s.amount}>{holder}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Cap</span>
									<span className={`numeric ${s.amount}`}>${money(value)}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Until</span>
									<span className={s.amount}>{expires}</span>
								</li>
							</ul>
							<p className={s.cardNote}>
								{holder} can spend up to ${money(value)} until {expires}. You can
								revoke it at any time, and the money stays yours and keeps earning
								until they actually spend it.
							</p>
							<div style={{ marginTop: "var(--s-6)" }}>
								<PinGate
									action="Granting an allowance asks for your PIN."
									onConfirm={confirm}
									onCancel={() => setGating(false)}
								/>
							</div>
						</>
					) : (
						<form className={s.form} onSubmit={review}>
							<div className={s.field}>
								<label className={s.label} htmlFor="leash-holder">
									Who holds it
								</label>
								<input
									id="leash-holder"
									className="rinde-input"
									placeholder="@handle or an agent key"
									value={holder}
									onChange={(e) => setHolder(e.target.value)}
								/>
							</div>
							<div className={s.fieldRow}>
								<div className={s.field}>
									<label className={s.label} htmlFor="leash-cap">
										Cap
									</label>
									<input
										id="leash-cap"
										className="rinde-input"
										inputMode="decimal"
										placeholder="0.00"
										value={cap}
										onChange={(e) => setCap(e.target.value.replace(/[^0-9.]/g, ""))}
									/>
									<span className={s.hint}>${money(balance)} available</span>
								</div>
								<div className={s.field}>
									<label className={s.label} htmlFor="leash-expires">
										Stops on
									</label>
									<input
										id="leash-expires"
										className="rinde-input"
										type="date"
										value={expires}
										onChange={(e) => setExpires(e.target.value)}
									/>
								</div>
							</div>
							<div className={s.field}>
								<label className={s.label} htmlFor="leash-purpose">
									What it is for, optional
								</label>
								<input
									id="leash-purpose"
									className="rinde-input"
									placeholder="Groceries, a subscription, an agent"
									value={purpose}
									onChange={(e) => setPurpose(e.target.value.slice(0, 48))}
								/>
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
						<h2 className={s.cardTitle}>Active leashes</h2>
					</div>
					{leashes.length === 0 ? (
						<Empty icon={Link2} line="Nothing on a leash." />
					) : (
						<ul className={s.list}>
							{leashes.map((leash) => {
								const pct = Math.min(100, Math.round((leash.spent / leash.cap) * 100))
								return (
									<li key={leash.id} className={s.listRow}>
										<div>
											<div className={s.rowLabel}>{leash.holder}</div>
											<div className={s.rowMeta}>
												{leash.purpose} · ${money(leash.spent)} of $
												{money(leash.cap)} used · until {leash.expires}
											</div>
											<div className={s.bar} style={{ marginTop: 8 }}>
												<span className={s.barFill} style={{ width: `${pct}%` }} />
											</div>
										</div>
										<div className={s.rowRight}>
											{leash.revoked ? (
												<span className={s.pill}>Revoked</span>
											) : (
												<>
													<span className={`${s.pill} ${s.pillLive}`}>Active</span>
													<RevokeButton id={leash.id} />
												</>
											)}
										</div>
									</li>
								)
							})}
						</ul>
					)}
				</section>
			</div>
		</div>
	)
}

function RevokeButton({ id }: { id: string }) {
	const { revokeLeash } = useMockAccount()
	return (
		<button type="button" className="btn-link" onClick={() => revokeLeash(id)}>
			Revoke
		</button>
	)
}
