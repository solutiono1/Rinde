import { useCallback, useEffect, useState } from "react"
import { Users } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import Empty from "../components/app/Empty"
import { api, ApiError, ApiUnreachable, type SplitRow } from "../lib/api"
import { money, units } from "../lib/money"
import s from "../styles/app-page.module.css"

/* UX.md §5. Share a cost by handle, and each person settles their own share.
 *
 * Online this is the deployed rinde-split contract. It holds nothing: a
 * settle moves money straight from the person who owes to the person who
 * wrote the tab, so there is never a half-collected pot sitting anywhere.
 * That is also why a share is settled by its own owner and nobody else. */

function day(unix: number) {
	return new Date(unix * 1000).toISOString().slice(0, 10)
}

function short(address: string) {
	return `${address.slice(0, 4)}…${address.slice(-4)}`
}

/** Even shares, with the remainder on the last one so the total is exact. */
export function shareOut(total: number, people: number): string[] {
	const stroops = Math.round(total * 1e7)
	const each = Math.floor(stroops / people)
	return Array.from({ length: people }, (_, i) =>
		((i === people - 1 ? stroops - each * (people - 1) : each) / 1e7).toFixed(7),
	)
}

export default function Split() {
	const mock = useMockAccount()
	const { online } = mock

	const [wrote, setWrote] = useState<SplitRow[]>([])
	const [owe, setOwe] = useState<SplitRow[]>([])
	const [ready, setReady] = useState(false)
	const [note, setNote] = useState<string | null>(null)

	const [description, setDescription] = useState("")
	const [total, setTotal] = useState("")
	const [people, setPeople] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [gating, setGating] = useState(false)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	const value = Number(total)
	const handles = people
		.split(",")
		.map((h) => h.trim().replace(/^@/, ""))
		.filter(Boolean)

	const read = useCallback(async () => {
		try {
			const said = await api.splits()
			setWrote(said.wrote)
			setOwe(said.owe)
			setReady(said.ready)
			setNote(said.error ?? null)
		} catch (problem) {
			setReady(false)
			if (problem instanceof ApiError) setNote(problem.message)
			else if (problem instanceof ApiUnreachable) setNote("Rinde cannot reach the server.")
			else throw problem
		}
	}, [])

	useEffect(() => {
		if (online) void read()
	}, [online, read])

	function submit(e: React.FormEvent) {
		e.preventDefault()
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
		if (handles.length > 20) {
			setError("That is too many people for one split.")
			return
		}
		setError(null)
		setRefusal(null)

		if (!online) {
			mock.createSplit(
				description.trim(),
				value,
				handles.map((h) => `@${h}`),
			)
			clear()
			return
		}
		setGating(true)
	}

	function clear() {
		setGating(false)
		setDescription("")
		setTotal("")
		setPeople("")
	}

	async function confirm(pin: string) {
		setBusy(true)
		setRefusal(null)
		try {
			const addresses = await Promise.all(handles.map((who) => api.person(who)))
			const amounts = shareOut(value, addresses.length)
			const owed = addresses.map((person, i) => ({ who: person.address, amount: amounts[i]! }))
			const { grant } = await api.verifyPin(pin, "split.create", {
				members: owed.map((o) => o.who),
				total: owed.reduce((sum, o) => sum + Number(o.amount), 0).toFixed(7),
			})
			const said = await api.createSplit(grant, {
				description: description.trim(),
				owed,
			})
			setWrote(said.wrote)
			setReady(true)
			clear()
		} catch (problem) {
			if (problem instanceof ApiError) setRefusal(problem.message)
			else if (problem instanceof ApiUnreachable) setRefusal("Rinde cannot reach the server.")
			else throw problem
		} finally {
			setBusy(false)
		}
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

					{gating ? (
						<>
							<ul className={s.list}>
								<li className={s.listRow}>
									<span className={s.rowLabel}>What for</span>
									<span className={s.amount}>{description.trim()}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Total</span>
									<span className={`numeric ${s.amount}`}>
										{units(value)} XLM
									</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Each</span>
									<span className={`numeric ${s.amount}`}>
										{units(value / handles.length)} XLM
									</span>
								</li>
							</ul>
							<p className={s.cardNote}>
								{handles.map((h) => `@${h}`).join(", ")} each owe their share. Nothing
								moves now. Each of them pays from their own balance, straight to you.
							</p>
							<div style={{ marginTop: "var(--s-6)" }}>
								<PinGate
									action="Writing a tab down asks for your PIN."
									real
									busy={busy}
									problem={refusal}
									onConfirm={confirm}
									onCancel={() => setGating(false)}
								/>
							</div>
						</>
					) : (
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
									{online ? <span className={s.hint}>In XLM</span> : null}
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
									{online ? "Review" : "Create split"}
								</button>
							</div>
						</form>
					)}
				</section>

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Your splits</h2>
					</div>
					{online && note && !ready ? <p className={s.cardNote}>{note}</p> : null}

					{online ? (
						wrote.length === 0 && owe.length === 0 ? (
							<Empty icon={Users} line="No splits yet." />
						) : (
							<>
								{wrote.map((split) => (
									<Tab key={`w${split.id}`} split={split} />
								))}
								{owe.length ? (
									<>
										<div className={s.cardHead} style={{ marginTop: "var(--s-6)" }}>
											<h2 className={s.cardTitle}>You are on these</h2>
										</div>
										{owe.map((split) => (
											<Tab key={`o${split.id}`} split={split} onPaid={read} />
										))}
									</>
								) : null}
							</>
						)
					) : mock.splits.length === 0 ? (
						<Empty icon={Users} line="No splits yet." />
					) : (
						mock.splits.map((split) => {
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
															onClick={() => mock.settleShare(split.id, share.handle)}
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

					{online ? null : (
						<p className={s.cardNote}>
							In the live build each person gets a notification and settles with one
							tap. Here you can mark a share settled to see the state change.
						</p>
					)}
				</section>
			</div>
		</div>
	)
}

/** One tab, as the contract has it. */
function Tab({ split, onPaid }: { split: SplitRow; onPaid?: () => Promise<void> }) {
	const settled = split.shares.filter((share) => share.settled).length
	const [paying, setPaying] = useState(false)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	return (
		<div style={{ marginBottom: "var(--s-6)" }}>
			<div className={s.cardHead}>
				<div>
					<div className={s.rowLabel}>{split.description}</div>
					<div className={s.rowMeta}>
						{units(Number(split.total))} XLM · {day(split.createdAt)} · {settled} of{" "}
						{split.shares.length} settled
						{split.yours ? "" : ` · by @${split.creatorName ?? short(split.creator)}`}
					</div>
				</div>
				<span className={`${s.pill} ${split.settled ? s.pillLive : ""}`}>
					{split.settled ? "Settled" : "Open"}
				</span>
			</div>
			<ul className={s.list}>
				{split.shares.map((share) => (
					<li key={share.member} className={s.listRow}>
						<div>
							<div className={s.rowLabel}>
								{share.you ? "You" : `@${share.name ?? short(share.member)}`}
							</div>
							<div className={s.rowMeta}>
								{share.settled ? "Paid their share" : "Waiting"}
							</div>
						</div>
						<div className={s.rowRight}>
							<span className={`numeric ${s.amount}`}>
								{units(Number(share.amount))} XLM
							</span>
							{share.you && !share.settled && onPaid ? (
								<button
									type="button"
									className="btn-link"
									onClick={() => setPaying(true)}
								>
									Pay my share
								</button>
							) : null}
						</div>
					</li>
				))}
			</ul>
			{paying && onPaid ? (
				<div style={{ marginTop: 12, maxWidth: 360 }}>
					<PinGate
						action="Paying your share asks for your PIN."
						real
						busy={busy}
						problem={refusal}
						onCancel={() => setPaying(false)}
						onConfirm={async (pin) => {
							const mine = split.shares.find((share) => share.you)
							if (!mine) return
							setBusy(true)
							setRefusal(null)
							try {
								const { grant } = await api.verifyPin(pin, "split.settle", {
									split: split.id,
									amount: mine.amount,
								})
								await api.settleSplit(split.id, grant)
								await onPaid()
								setPaying(false)
							} catch (problem) {
								if (problem instanceof ApiError) setRefusal(problem.message)
								else if (problem instanceof ApiUnreachable)
									setRefusal("Rinde cannot reach the server.")
								else throw problem
							} finally {
								setBusy(false)
							}
						}}
					/>
				</div>
			) : null}
		</div>
	)
}
