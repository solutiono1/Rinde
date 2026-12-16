import { useState } from "react"
import { Users } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import s from "../styles/app-page.module.css"
import Empty from "../components/app/Empty"

/* UX.md §5. Create a split, each participant settles from their own Rinde
   balance, and the detail shows who has paid. */

function money(v: number) {
	return v.toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export default function Split() {
	const { splits, createSplit, settleShare } = useMockAccount()
	const [description, setDescription] = useState("")
	const [total, setTotal] = useState("")
	const [people, setPeople] = useState("")
	const [error, setError] = useState<string | null>(null)

	function submit(e: React.FormEvent) {
		e.preventDefault()
		const handles = people
			.split(",")
			.map((h) => h.trim().replace(/^@/, ""))
			.filter(Boolean)
			.map((h) => `@${h}`)
		const value = Number(total)

		if (!description.trim()) {
			setError("Give the split a name so people know what it is.")
			return
		}
		if (!Number.isFinite(value) || value <= 0) {
			setError("Enter a total above zero.")
			return
		}
		if (handles.length === 0) {
			setError("Add at least one handle.")
			return
		}
		setError(null)
		createSplit(description.trim(), value, handles)
		setDescription("")
		setTotal("")
		setPeople("")
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="card"
				title="Split"
				sub="Share a cost by handle. Each person settles from their own balance, so nobody types an amount twice."
			/>

			<div className={s.cols}>
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>New split</h2>
					</div>
					<form className={s.form} onSubmit={submit}>
						<div className={s.field}>
							<label className={s.label} htmlFor="split-desc">
								What is it for
							</label>
							<input
								id="split-desc"
								className="rinde-input"
								placeholder="Dinner, rent, tickets"
								value={description}
								onChange={(e) => setDescription(e.target.value.slice(0, 60))}
							/>
						</div>
						<div className={s.fieldRow}>
							<div className={s.field}>
								<label className={s.label} htmlFor="split-total">
									Total
								</label>
								<input
									id="split-total"
									className="rinde-input"
									inputMode="decimal"
									placeholder="0.00"
									value={total}
									onChange={(e) => setTotal(e.target.value.replace(/[^0-9.]/g, ""))}
								/>
							</div>
							<div className={s.field}>
								<label className={s.label} htmlFor="split-people">
									Who is in
								</label>
								<input
									id="split-people"
									className="rinde-input"
									placeholder="@jules, @ade, @mira"
									value={people}
									onChange={(e) => setPeople(e.target.value)}
								/>
								<span className={s.hint}>Separate handles with a comma.</span>
							</div>
						</div>
						{error ? <p className={s.error}>{error}</p> : null}
						<div className={s.actions}>
							<button type="submit" className="btn-primary">
								Create split
							</button>
						</div>
					</form>
				</section>

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Your splits</h2>
					</div>

					{splits.length === 0 ? (
						<Empty icon={Users} line="No splits yet." />
					) : (
						splits.map((split) => {
							const settled = split.shares.filter((sh) => sh.settled).length
							return (
								<div key={split.id} style={{ marginBottom: "var(--s-6)" }}>
									<div className={s.cardHead}>
										<div>
											<div className={s.rowLabel}>{split.description}</div>
											<div className={s.rowMeta}>
												${money(split.total)} · {split.created} · {settled} of{" "}
												{split.shares.length} settled
											</div>
										</div>
										<span
											className={`${s.pill} ${
												settled === split.shares.length ? s.pillLive : ""
											}`}
										>
											{settled === split.shares.length ? "Settled" : "Open"}
										</span>
									</div>
									<ul className={s.list}>
										{split.shares.map((share) => (
											<li key={share.handle} className={s.listRow}>
												<div>
													<div className={s.rowLabel}>{share.handle}</div>
													<div className={s.rowMeta}>
														{share.settled ? "Paid their share" : "Waiting"}
													</div>
												</div>
												<div className={s.rowRight}>
													<span className={`numeric ${s.amount}`}>
														${money(share.amount)}
													</span>
													{share.settled ? null : (
														<button
															type="button"
															className="btn-link"
															onClick={() => settleShare(split.id, share.handle)}
														>
															Mark settled
														</button>
													)}
												</div>
											</li>
										))}
									</ul>
								</div>
							)
						})
					)}

					<p className={s.cardNote}>
						In the live build each person gets a notification and settles with one
						tap. Here you can mark a share settled to see the state change.
					</p>
				</section>
			</div>
		</div>
	)
}
