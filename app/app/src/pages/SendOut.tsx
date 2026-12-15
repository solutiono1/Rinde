import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Banknote, Check, Wallet } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import PinGate from "../components/app/PinGate"
import { money, usd } from "../lib/money"
import s from "../styles/app-page.module.css"
import o from "./SendOut.module.css"

/* UX.md section 8, the outbound half. Arrive reversed: pick where it goes,
   say how much, pass the money lock, then watch the same kind of tracker
   rather than a spinner that tells you nothing.

   Only Stellar is selectable, because only Stellar is built. Every other
   chain is listed and marked, which is the rule the rest of the app follows:
   say what is not there rather than draw it and hope. */

type Stage = "compose" | "confirm" | "moving" | "done"

/* What actually happens to a Stellar payment, in order. A bridged route adds
   a convert and a bridge step between the first and the second; those appear
   when an outbound adapter for that chain ships. */
const TRACK = [
	"Redeeming from the fund",
	"Signing with your key",
	"Submitted to Stellar",
	"Confirmed on Stellar",
] as const

/** Stellar public keys: 56 characters, base32, starting with G. */
const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/

export default function SendOut() {
	const { chains, balance, benjiAmount, sendOut } = useMockAccount()
	const [chain, setChain] = useState("Stellar")
	const [address, setAddress] = useState("")
	const [amount, setAmount] = useState("")
	const [error, setError] = useState("")
	const [stage, setStage] = useState<Stage>("compose")
	const [step, setStep] = useState(0)
	const [txRef, setTxRef] = useState("")

	const value = Number(amount)
	const picked = chains.find((c) => c.name === chain)
	const live = picked?.status === "live"

	/* The tracker walks itself. In the real build each step is a webhook from
	   the chain adapter, not a timer. */
	useEffect(() => {
		if (stage !== "moving") return
		if (step >= TRACK.length - 1) {
			const t = window.setTimeout(() => setStage("done"), 700)
			return () => window.clearTimeout(t)
		}
		const t = window.setTimeout(() => setStep((n) => n + 1), 1100)
		return () => window.clearTimeout(t)
	}, [stage, step])

	function review(e: React.FormEvent) {
		e.preventDefault()
		if (!live) {
			setError(`Sending out to ${chain} is not built yet.`)
			return
		}
		if (!STELLAR_ADDRESS.test(address.trim())) {
			setError("That is not a Stellar address. They are 56 characters and start with G.")
			return
		}
		if (!Number.isFinite(value) || value <= 0) {
			setError("Enter an amount above zero.")
			return
		}
		if (value > balance) {
			setError(`That is more than your balance of ${usd(balance)}.`)
			return
		}
		setError("")
		setStage("confirm")
	}

	function confirm() {
		setTxRef(sendOut(chain, address.trim(), value))
		setStep(0)
		setStage("moving")
	}

	function again() {
		setAddress("")
		setAmount("")
		setTxRef("")
		setStep(0)
		setStage("compose")
	}

	/* How much has to come out of the fund to cover this payment. The rest
	   keeps earning, which is the whole point of holding it there. */
	const fromFund = Math.min(benjiAmount, value > 0 ? value : 0)

	return (
		<div className={s.page}>
			<PageHead
				icon="rocket"
				title="Send out"
				sub="Money out to an address on a chain. Sending to a person on Rinde is a handle, not this."
			/>

			<div className={`${s.cols} ${s.colsLead}`}>
				<section className={s.card}>
					<div className={s.steps} aria-hidden="true">
						{["Details", "Confirm", "On its way"].map((label, i) => (
							<span
								key={label}
								className={`${s.step} ${
									i <= ["compose", "confirm", "moving"].indexOf(stage) ||
									stage === "done"
										? s.stepDone
										: ""
								}`}
							/>
						))}
					</div>

					{stage === "compose" ? (
						<form className={s.form} onSubmit={review}>
							<div className={s.field}>
								<span className={s.label}>Where it goes</span>
								<div className={o.chains}>
									{chains.map((c) => {
										const on = c.name === chain
										const ready = c.status === "live"
										return (
											<button
												key={c.name}
												type="button"
												className={`${o.chain} ${on ? o.chainOn : ""}`}
												onClick={() => {
													setChain(c.name)
													setError("")
												}}
												aria-pressed={on}
											>
												{c.name}
												{ready ? null : (
													<span className={o.chainNote}>Not yet</span>
												)}
											</button>
										)
									})}
								</div>
								<span className={s.hint}>
									Stellar is the one built. The rest arrive with their
									adapters, inbound first.
								</span>
							</div>

							<div className={s.field}>
								<label className={s.label} htmlFor="out-address">
									{chain} address
								</label>
								<input
									id="out-address"
									className="rinde-input"
									value={address}
									onChange={(e) => setAddress(e.target.value.trim())}
									placeholder="G..."
									autoComplete="off"
									spellCheck={false}
									disabled={!live}
								/>
								<span className={s.hint}>
									Check it twice. A payment out cannot be pulled back.
								</span>
							</div>

							<div className={s.field}>
								<label className={s.label} htmlFor="out-amount">
									Amount
								</label>
								<input
									id="out-amount"
									className="rinde-input"
									inputMode="decimal"
									value={amount}
									onChange={(e) =>
										setAmount(e.target.value.replace(/[^0-9.]/g, ""))
									}
									placeholder="0.00"
									disabled={!live}
								/>
								<span className={s.hint}>${money(balance)} available</span>
							</div>

							{error ? <p className={s.error}>{error}</p> : null}

							<div className={s.actions}>
								<button type="submit" className="btn-primary" disabled={!live}>
									Review
								</button>
							</div>
						</form>
					) : null}

					{stage === "confirm" ? (
						<>
							<dl className={o.review}>
								<div>
									<dt>To</dt>
									<dd className={s.mono}>{address}</dd>
								</div>
								<div>
									<dt>Chain</dt>
									<dd>{chain}</dd>
								</div>
								<div>
									<dt>Amount</dt>
									<dd className="numeric">{usd(value)}</dd>
								</div>
								<div>
									<dt>Out of the fund</dt>
									<dd className="numeric">{usd(fromFund)}</dd>
								</div>
							</dl>
							<PinGate
								action={`Sending ${usd(value)} out to ${chain}.`}
								onConfirm={confirm}
								onCancel={() => setStage("compose")}
							/>
						</>
					) : null}

					{stage === "moving" || stage === "done" ? (
						<>
							<ol className={o.track}>
								{TRACK.map((label, i) => {
									const done = stage === "done" || i < step
									const now = stage === "moving" && i === step
									return (
										<li
											key={label}
											className={`${o.trackRow} ${done ? o.trackDone : ""} ${
												now ? o.trackNow : ""
											}`}
										>
											<span className={o.trackDot}>
												{done ? (
													<Check size={13} strokeWidth={3} aria-hidden="true" />
												) : null}
											</span>
											{label}
										</li>
									)
								})}
							</ol>

							{stage === "done" ? (
								<>
									<p className={s.cardNote}>
										{usd(value)} left your balance. Reference{" "}
										<span className={s.mono}>{txRef}</span>
									</p>
									<div className={s.actions}>
										<button type="button" className="btn-secondary" onClick={again}>
											Send another
										</button>
										<Link to="/wallet" className="btn-link">
											See it in Wallet
										</Link>
									</div>
								</>
							) : (
								<p className={s.cardNote}>
									This stays here if you leave the page. Nothing is waiting on
									you.
								</p>
							)}
						</>
					) : null}
				</section>

				<div className={o.side}>
					<section className={s.card}>
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>Other ways out</h2>
						</div>
						<ul className={s.list}>
							<li className={o.doorRow}>
								<span className={`${s.chip} ${s.chipAccent}`}>
									<Wallet size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>To a person on Rinde</div>
									<div className={s.rowMeta}>
										A handle, not an address. Instant and free.
									</div>
								</div>
								<Link to="/send" className="btn-link">
									Send
								</Link>
							</li>
							<li className={o.doorRow}>
								<span className={s.chip}>
									<Banknote size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>To a bank account</div>
									<div className={s.rowMeta}>
										MoonPay, on sandbox credentials. Payout partners differ by
										country.
									</div>
								</div>
								<Link to="/arrive#cash-out" className="btn-link">
									Cash out
								</Link>
							</li>
						</ul>
					</section>

					<section className={`${s.card} ${s.cardTint}`}>
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>What it costs you</h2>
						</div>
						<p className={s.cardNote} style={{ marginTop: 0 }}>
							Only the part you send stops earning. The rest stays in the fund
							through the whole payment, so a small transfer does not take your
							balance out of it.
						</p>
						<p className={s.cardNote}>
							The Stellar fee comes out of the reserve held back for it, not out
							of the amount you typed.
						</p>
					</section>
				</div>
			</div>
		</div>
	)
}
