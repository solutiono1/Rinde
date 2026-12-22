import { useCallback, useEffect, useState } from "react"
import { Lock } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import Empty from "../components/app/Empty"
import { api, ApiError, ApiUnreachable, type PledgeRow } from "../lib/api"
import { money, units } from "../lib/money"
import s from "../styles/app-page.module.css"

/* UX.md §7. Lock money against a goal, name a witness, set a deadline.
 *
 * Online this is the deployed rinde-pledge contract, which really does hold
 * the money: creating one redeems from the fund if it has to, and only the
 * witness can say whether it was kept, and only after the deadline. The
 * slash behaviour is spelled out before the money moves, not after. */

const DEMO_STATUS: Record<string, string> = {
	awaiting: "Awaiting witness",
	kept: "Kept",
	expired: "Expired",
}

type Row = {
	key: string
	goal: string
	witness: string
	deadline: string
	amount: number
	stage: string
	tone: "live" | "warn" | "plain"
	call: PledgeRow | null
}

function day(unix: number) {
	return new Date(unix * 1000).toISOString().slice(0, 10)
}

export default function Pledge() {
	const mock = useMockAccount()
	const { online, balance } = mock

	const [rows, setRows] = useState<PledgeRow[]>([])
	const [witnessing, setWitnessing] = useState<PledgeRow[]>([])
	const [ready, setReady] = useState(false)
	const [note, setNote] = useState<string | null>(null)

	const [amount, setAmount] = useState("")
	const [goal, setGoal] = useState("")
	const [witness, setWitness] = useState("")
	const [forfeit, setForfeit] = useState("")
	const [deadline, setDeadline] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [gating, setGating] = useState(false)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	const value = Number(amount)
	const goesTo = forfeit.trim() || witness

	const read = useCallback(async () => {
		try {
			const said = await api.pledges()
			setRows(said.pledges)
			setWitnessing(said.witnessing)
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

	const list: Row[] = online
		? rows.map((row) => ({
				key: String(row.id),
				goal: row.goal,
				witness: row.witnessName ? `@${row.witnessName}` : short(row.witness),
				deadline: day(row.deadline),
				amount: Number(row.amount),
				stage: row.stage,
				tone:
					row.status === "kept" ? "live" : row.status === "pending" ? "plain" : "warn",
				call: row.yoursToCall ? row : null,
			}))
		: mock.pledges.map((p) => ({
				key: p.id,
				goal: p.goal,
				witness: p.witness,
				deadline: p.deadline,
				amount: p.amount,
				stage: DEMO_STATUS[p.status] ?? p.status,
				tone: p.status === "kept" ? "live" : p.status === "expired" ? "warn" : "plain",
				call: null,
			}))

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
		if (!online && value > balance) {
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
		setRefusal(null)
		setWitness(`@${who}`)
		setGating(true)
	}

	function clear() {
		setGating(false)
		setAmount("")
		setGoal("")
		setWitness("")
		setForfeit("")
		setDeadline("")
	}

	async function confirm(pin: string) {
		if (!online) {
			mock.createPledge({ amount: value, goal: goal.trim(), witness, deadline })
			clear()
			return
		}

		const at = Math.floor(new Date(`${deadline}T12:00:00Z`).getTime() / 1000)
		setBusy(true)
		setRefusal(null)
		try {
			const [seen, keeps] = await Promise.all([
				api.person(witness.trim().replace(/^@/, "")),
				api.person(goesTo.trim().replace(/^@/, "")),
			])
			const { grant } = await api.verifyPin(pin, "pledge.create", {
				amount: value.toFixed(7),
				witness: seen.address,
				forfeitTo: keeps.address,
				deadline: at,
			})
			const said = await api.createPledge(grant, {
				amount: value.toFixed(7),
				goal: goal.trim(),
				witness: seen.address,
				forfeitTo: keeps.address,
				deadline: at,
			})
			setRows(said.pledges)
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
									<span className={`numeric ${s.amount}`}>
										{online ? `${units(value)} XLM` : `$${money(value)}`}
									</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Witness</span>
									<span className={s.amount}>{witness}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Goes to if broken</span>
									<span className={s.amount}>{goesTo}</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Deadline</span>
									<span className={s.amount}>{deadline}</span>
								</li>
							</ul>
							<p className={s.cardNote}>
								{online ? `${units(value)} XLM` : `$${money(value)}`} moves into the
								pledge contract and leaves your spendable balance. If {witness}{" "}
								confirms after {deadline} it comes back to you. If they say you broke
								it, or nobody calls it for three days after the deadline, it goes to{" "}
								{goesTo}.
							</p>
							<div style={{ marginTop: "var(--s-6)" }}>
								<PinGate
									action="Locking money asks for your PIN."
									real={online}
									busy={busy}
									problem={refusal}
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
									onChange={(e) => setGoal(e.target.value.slice(0, 60))}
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
									<span className={s.hint}>
										{online ? "In XLM" : `$${money(balance)} available`}
									</span>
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
							<div className={s.field}>
								<label className={s.label} htmlFor="pledge-forfeit">
									Goes to if you break it, optional
								</label>
								<input
									id="pledge-forfeit"
									className="rinde-input"
									placeholder="@handle"
									value={forfeit}
									onChange={(e) => setForfeit(e.target.value)}
								/>
								<span className={s.hint}>The witness, unless you say otherwise.</span>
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
					{online && note && !ready ? <p className={s.cardNote}>{note}</p> : null}
					{list.length === 0 ? (
						<Empty icon={Lock} line="Nothing locked right now." />
					) : (
						<ul className={s.list}>
							{list.map((row) => (
								<li key={row.key} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{row.goal}</div>
										<div className={s.rowMeta}>
											Witness {row.witness} · by {row.deadline}
										</div>
										{row.call ? (
											<Call pledge={row.call} onDone={read} />
										) : null}
									</div>
									<div className={s.rowRight}>
										<span className={`numeric ${s.amount}`}>
											{online
												? `${units(row.amount)} XLM`
												: `$${money(row.amount)}`}
										</span>
										<span
											className={`${s.pill} ${
												row.tone === "live"
													? s.pillLive
													: row.tone === "warn"
														? s.pillWarn
														: ""
											}`}
										>
											{row.stage}
										</span>
									</div>
								</li>
							))}
						</ul>
					)}
					{witnessing.length ? (
						<>
							<div className={s.cardHead} style={{ marginTop: "var(--s-6)" }}>
								<h2 className={s.cardTitle}>You are the witness</h2>
							</div>
							<ul className={s.list}>
								{witnessing.map((row) => (
									<li key={`w${row.id}`} className={s.listRow}>
										<div>
											<div className={s.rowLabel}>{row.goal}</div>
											<div className={s.rowMeta}>
												{row.ownerName ? `@${row.ownerName}` : short(row.owner)} ·
												by {day(row.deadline)}
											</div>
											{row.yoursToCall ? <Call pledge={row} onDone={read} /> : null}
										</div>
										<div className={s.rowRight}>
											<span className={`numeric ${s.amount}`}>
												{units(Number(row.amount))} XLM
											</span>
											<span className={s.pill}>{row.stage}</span>
										</div>
									</li>
								))}
							</ul>
						</>
					) : null}
				</section>
			</div>
		</div>
	)
}

function short(address: string) {
	return `${address.slice(0, 4)}…${address.slice(-4)}`
}

/**
 * The witness speaking.
 *
 * Only shown on a pledge you witness, once the deadline has passed. It
 * signs, so it asks for the PIN, and the PIN is tied to which way you
 * called it.
 */
function Call({ pledge, onDone }: { pledge: PledgeRow; onDone: () => Promise<void> }) {
	const [kept, setKept] = useState<boolean | null>(null)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	if (kept === null) {
		return (
			<div className={s.actions} style={{ marginTop: 10 }}>
				<button type="button" className="btn-link" onClick={() => setKept(true)}>
					They kept it
				</button>
				<button type="button" className="btn-link" onClick={() => setKept(false)}>
					They did not
				</button>
			</div>
		)
	}

	return (
		<div style={{ marginTop: 12, maxWidth: 320 }}>
			<PinGate
				action={
					kept
						? "Confirming it was kept asks for your PIN."
						: "Calling it broken asks for your PIN."
				}
				real
				busy={busy}
				problem={refusal}
				onCancel={() => setKept(null)}
				onConfirm={async (pin) => {
					setBusy(true)
					setRefusal(null)
					try {
						const { grant } = await api.verifyPin(pin, "pledge.resolve", {
							pledge: pledge.id,
							kept,
						})
						await api.resolvePledge(pledge.id, grant, kept)
						await onDone()
						setKept(null)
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
	)
}
