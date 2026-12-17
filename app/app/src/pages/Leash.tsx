import { useCallback, useEffect, useState } from "react"
import { Link2 } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import Empty from "../components/app/Empty"
import { api, ApiError, ApiUnreachable, type LeashRow } from "../lib/api"
import { money, units } from "../lib/money"
import s from "../styles/app-page.module.css"

/* UX.md §6. A capped, revocable allowance.
 *
 * Online this is the deployed rinde-leash contract: opening one sets the
 * token's own allowance as well, so the cap holds even if the contract is
 * wrong, and the money stays in the account and keeps earning until the
 * spender actually spends. Offline it is the demo list, in dollars. */

/** One shape for the list, whichever side it came from. */
type Row = {
	key: string
	who: string
	label: string
	cap: number
	spent: number
	until: string
	state: string
	live: boolean
	id: number | null
}

function day(unix: number) {
	return new Date(unix * 1000).toISOString().slice(0, 10)
}

export default function Leash() {
	const mock = useMockAccount()
	const { online, balance } = mock

	const [rows, setRows] = useState<LeashRow[]>([])
	const [held, setHeld] = useState<LeashRow[]>([])
	const [ready, setReady] = useState(false)
	const [note, setNote] = useState<string | null>(null)

	const [holder, setHolder] = useState("")
	const [cap, setCap] = useState("")
	const [expires, setExpires] = useState("")
	const [purpose, setPurpose] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [gating, setGating] = useState(false)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	const value = Number(cap)

	const read = useCallback(async () => {
		try {
			const said = await api.leashes()
			setRows(said.leashes)
			setHeld(said.held)
			setReady(said.ready)
			setNote(said.error ?? null)
		} catch (problem) {
			setReady(false)
			setNote(
				problem instanceof ApiError
					? problem.message
					: problem instanceof ApiUnreachable
						? "Rinde cannot reach the server."
						: null,
			)
			if (!(problem instanceof ApiError) && !(problem instanceof ApiUnreachable)) throw problem
		}
	}, [])

	useEffect(() => {
		if (online) void read()
	}, [online, read])

	const list: Row[] = online
		? rows.map((row) => ({
				key: String(row.id),
				who: row.spenderName ? `@${row.spenderName}` : short(row.spender),
				label: row.label,
				cap: Number(row.cap),
				spent: Number(row.spent),
				until: day(row.expiresAt),
				state: row.state,
				live: row.state === "Live",
				id: row.id,
			}))
		: mock.leashes.map((leash) => ({
				key: leash.id,
				who: leash.holder,
				label: leash.purpose,
				cap: leash.cap,
				spent: leash.spent,
				until: leash.expires,
				state: leash.revoked ? "Cut" : "Live",
				live: !leash.revoked,
				id: null,
			}))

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
		if (!online && value > balance) {
			setError(`You only have $${money(balance)} to back this.`)
			return
		}
		if (!expires) {
			setError("Pick a date it stops.")
			return
		}
		setError(null)
		setRefusal(null)
		setHolder(`@${who}`)
		setGating(true)
	}

	function clear() {
		setGating(false)
		setHolder("")
		setCap("")
		setExpires("")
		setPurpose("")
	}

	async function confirm(pin: string) {
		const label = purpose.trim() || "No label"
		if (!online) {
			mock.createLeash({ holder, cap: value, expires, purpose: label })
			clear()
			return
		}

		/* Midday, not midnight, so a leash set for today does not expire the
		   moment it is written. The contract refuses anything already past. */
		const expiresAt = Math.floor(new Date(`${expires}T12:00:00Z`).getTime() / 1000)
		setBusy(true)
		setRefusal(null)
		try {
			/* Resolve first: the grant is hashed against the address, so the
			   confirmation is tied to the person the screen showed. */
			const who = await api.person(holder.trim().replace(/^@/, ""))
			const { grant } = await api.verifyPin(pin, "leash.create", {
				spender: who.address,
				cap: value.toFixed(7),
				expiresAt,
			})
			const said = await api.createLeash(grant, {
				spender: who.address,
				cap: value.toFixed(7),
				expiresAt,
				label,
			})
			setRows(said.leashes)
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
									<span className={`numeric ${s.amount}`}>
										{online ? `${units(value)} XLM` : `$${money(value)}`}
									</span>
								</li>
								<li className={s.listRow}>
									<span className={s.rowLabel}>Until</span>
									<span className={s.amount}>{expires}</span>
								</li>
							</ul>
							<p className={s.cardNote}>
								{holder} can spend up to{" "}
								{online ? `${units(value)} XLM` : `$${money(value)}`} until{" "}
								{expires}. You can cut it at any time, and the money stays yours
								and keeps earning until they actually spend it.
							</p>
							<div style={{ marginTop: "var(--s-6)" }}>
								<PinGate
									action="Granting an allowance asks for your PIN."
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
									<span className={s.hint}>
										{online ? "In XLM" : `$${money(balance)} available`}
									</span>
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
									onChange={(e) => setPurpose(e.target.value.slice(0, 40))}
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
					{online && note && !ready ? <p className={s.cardNote}>{note}</p> : null}
					{list.length === 0 ? (
						<Empty icon={Link2} line="Nothing on a leash." />
					) : (
						<ul className={s.list}>
							{list.map((row) => {
								const pct = Math.min(
									100,
									Math.round((row.spent / Math.max(row.cap, 0.0000001)) * 100),
								)
								return (
									<li key={row.key} className={s.listRow}>
										<div>
											<div className={s.rowLabel}>{row.who}</div>
											<div className={s.rowMeta}>
												{row.label} · {amount(row.spent, online)} of{" "}
												{amount(row.cap, online)} used · until {row.until}
											</div>
											<div className={s.bar} style={{ marginTop: 8 }}>
												<span className={s.barFill} style={{ width: `${pct}%` }} />
											</div>
										</div>
										<div className={s.rowRight}>
											{row.live ? (
												<>
													<span className={`${s.pill} ${s.pillLive}`}>Live</span>
													<Cut id={row.id} mockId={row.key} onDone={setRows} />
												</>
											) : (
												<span className={s.pill}>{row.state}</span>
											)}
										</div>
									</li>
								)
							})}
						</ul>
					)}
					{held.length ? (
						<>
							<div className={s.cardHead} style={{ marginTop: "var(--s-6)" }}>
								<h2 className={s.cardTitle}>Opened for you</h2>
							</div>
							<ul className={s.list}>
								{held.map((row) => (
									<li key={`h${row.id}`} className={s.listRow}>
										<div>
											<div className={s.rowLabel}>
												{row.ownerName ? `@${row.ownerName}` : short(row.owner)}
											</div>
											<div className={s.rowMeta}>
												{row.label} · {units(Number(row.left))} XLM left · until{" "}
												{day(row.expiresAt)}
											</div>
											{row.state === "Live" ? (
												<Spend leash={row} onDone={read} />
											) : null}
										</div>
										<div className={s.rowRight}>
											<span className={`${s.pill} ${row.state === "Live" ? s.pillLive : ""}`}>
												{row.state}
											</span>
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

function amount(value: number, online: boolean) {
	return online ? `${units(value)} XLM` : `$${money(value)}`
}

function short(address: string) {
	return `${address.slice(0, 4)}…${address.slice(-4)}`
}

/**
 * Cutting one.
 *
 * Online it needs the PIN, because it signs, so the row opens a small gate
 * in place of the button rather than acting on a single click.
 */
function Cut({
	id,
	mockId,
	onDone,
}: {
	id: number | null
	mockId: string
	onDone: (rows: LeashRow[]) => void
}) {
	const { online, revokeLeash } = useMockAccount()
	const [asking, setAsking] = useState(false)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	if (!online) {
		return (
			<button type="button" className="btn-link" onClick={() => revokeLeash(mockId)}>
				Cut
			</button>
		)
	}

	if (!asking) {
		return (
			<button type="button" className="btn-link" onClick={() => setAsking(true)}>
				Cut
			</button>
		)
	}

	return (
		<div style={{ minWidth: 220 }}>
			<PinGate
				action="Cutting a leash asks for your PIN."
				real
				busy={busy}
				problem={refusal}
				onCancel={() => setAsking(false)}
				onConfirm={async (pin) => {
					if (id === null) return
					setBusy(true)
					setRefusal(null)
					try {
						const { grant } = await api.verifyPin(pin, "leash.revoke", { leash: id })
						const said = await api.revokeLeash(id, grant)
						onDone(said.leashes)
						setAsking(false)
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

/**
 * Spending against a leash somebody opened for you.
 *
 * The contract asks the spender to sign, so this is the only side that can
 * do it, and the money comes out of the owner's account up to the cap.
 */
function Spend({ leash, onDone }: { leash: LeashRow; onDone: () => Promise<void> }) {
	const [open, setOpen] = useState(false)
	const [to, setTo] = useState("")
	const [sum, setSum] = useState("")
	const [gating, setGating] = useState(false)
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)

	if (!open) {
		return (
			<div className={s.actions} style={{ marginTop: 10 }}>
				<button type="button" className="btn-link" onClick={() => setOpen(true)}>
					Spend from it
				</button>
			</div>
		)
	}

	if (gating) {
		return (
			<div style={{ marginTop: 12, maxWidth: 320 }}>
				<PinGate
					action="Spending from a leash asks for your PIN."
					real
					busy={busy}
					problem={refusal}
					onCancel={() => setGating(false)}
					onConfirm={async (pin) => {
						setBusy(true)
						setRefusal(null)
						try {
							const who = await api.person(to.trim().replace(/^@/, ""))
							const { grant } = await api.verifyPin(pin, "leash.spend", {
								leash: leash.id,
								to: who.address,
								amount: Number(sum).toFixed(7),
							})
							await api.spendLeash(leash.id, grant, who.address, Number(sum).toFixed(7))
							await onDone()
							setOpen(false)
							setGating(false)
							setTo("")
							setSum("")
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

	return (
		<form
			className={s.form}
			style={{ marginTop: 12, maxWidth: 320 }}
			onSubmit={(e) => {
				e.preventDefault()
				setRefusal(null)
				if (!to.trim()) {
					setRefusal("Who is it going to?")
					return
				}
				if (!(Number(sum) > 0)) {
					setRefusal("Enter an amount above zero.")
					return
				}
				setGating(true)
			}}
		>
			<div className={s.field}>
				<label className={s.label} htmlFor={`spend-to-${leash.id}`}>
					To
				</label>
				<input
					id={`spend-to-${leash.id}`}
					className="rinde-input"
					placeholder="@handle"
					value={to}
					onChange={(e) => setTo(e.target.value)}
				/>
			</div>
			<div className={s.field}>
				<label className={s.label} htmlFor={`spend-sum-${leash.id}`}>
					Amount
				</label>
				<input
					id={`spend-sum-${leash.id}`}
					className="rinde-input"
					inputMode="decimal"
					placeholder="0.00"
					value={sum}
					onChange={(e) => setSum(e.target.value.replace(/[^0-9.]/g, ""))}
				/>
				<span className={s.hint}>{units(Number(leash.left))} XLM left on it</span>
			</div>
			{refusal ? <p className={s.error}>{refusal}</p> : null}
			<div className={s.actions}>
				<button type="submit" className="btn-primary">
					Review
				</button>
				<button type="button" className="btn-link" onClick={() => setOpen(false)}>
					Back
				</button>
			</div>
		</form>
	)
}
