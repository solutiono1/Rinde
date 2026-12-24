import { useState } from "react"
import { Link } from "react-router-dom"
import { CheckCircle2 } from "lucide-react"
import type { AssetCode } from "../lib/api"
import { useAccount } from "../providers/AccountProvider"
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
	const { balance, sendMoney, online, loan } = useAccount()
	const [stage, setStage] = useState<Stage>("compose")
	const [to, setTo] = useState("")
	const [amount, setAmount] = useState("")
	const [asset, setAsset] = useState<AssetCode>("XLM")
	const [note, setNote] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [txRef, setTxRef] = useState("")
	const [redeemed, setRedeemed] = useState<string | null>(null)
	const [real, setReal] = useState(false)
	const [busy, setBusy] = useState(false)
	/* What the server refused, which is not the same as a field being wrong. */
	const [refusal, setRefusal] = useState<string | null>(null)

	const value = Number(amount)
	/* Only offered where there is actually something to borrow against. A
	   choice that leads to a refusal is not a choice. */
	const canBorrow = loan?.available ? loan : null
	const headroom = canBorrow ? Number(canBorrow.borrowable) : 0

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
		if (asset === "XLM" && value > balance) {
			setError(`That is more than your balance of $${money(balance)}.`)
			return
		}
		if (asset !== "XLM" && canBorrow && value > headroom) {
			setError(`You can borrow up to $${money(headroom)} against what you hold.`)
			return
		}
		setError(null)
		setTo(`@${cleaned}`)
		setStage("confirm")
	}

	async function confirm(pin: string) {
		setBusy(true)
		setRefusal(null)
		const said = await sendMoney(to, value, note.trim(), pin, asset)
		setBusy(false)
		if (!said.ok) {
			setRefusal(said.message)
			return
		}
		setTxRef(said.reference)
		setRedeemed(said.redeemed)
		setReal(said.real)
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
								<span className={s.hint}>
									{asset === "XLM"
										? `$${money(balance)} available`
										: `$${money(headroom)} to borrow against your balance`}
								</span>
								{canBorrow ? (
									<div className={s.assetPick} role="group" aria-label="What to send">
										{(["XLM", "USDC"] as const).map((code) => (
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
								real={online}
								busy={busy}
								problem={refusal}
								onConfirm={confirm}
								onCancel={() => {
									setRefusal(null)
									setStage("compose")
								}}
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
						{redeemed ? (
							<p className={s.cardNote}>
								This redeemed {redeemed} from your earning balance. The rest is
								still earning.
							</p>
						) : null}
						<p className={s.cardNote}>
							{real ? "Transaction" : "Reference"}
						</p>
						{real ? (
							<p className={s.mono}>
								<a
									href={`https://stellar.expert/explorer/testnet/tx/${txRef}`}
									target="_blank"
									rel="noreferrer"
								>
									{txRef}
								</a>
							</p>
						) : (
							<p className={s.mono}>{txRef}</p>
						)}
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
									setRefusal(null)
									setRedeemed(null)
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
