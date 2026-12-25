import { useState } from "react"
import { Link } from "react-router-dom"
import { Banknote, Wallet } from "lucide-react"
import { useAccount, type SendResult } from "../providers/AccountProvider"
import PageHead from "../components/app/PageHead"
import PaymentReceipt from "../components/app/PaymentReceipt"
import PaymentTerms, { usePaymentAsset } from "../components/app/PaymentTerms"
import PinGate from "../components/app/PinGate"
import { amount as written, short } from "../lib/money"
import s from "../styles/app-page.module.css"
import o from "./SendOut.module.css"

/* UX.md section 8, the outbound half. The same payment Send makes, to an
   address instead of a handle: same terms, same PIN, same receipt.

   Stellar only, because that is the only chain Rinde can pay out on. */

type Stage = "compose" | "confirm" | "done"

/** Stellar public keys: 56 characters, base32, starting with G. */
const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/

export default function SendOut() {
	const { address: mine, sendMoney } = useAccount()
	const { asset, setAsset, choices, available, refuse } = usePaymentAsset()
	const [address, setAddress] = useState("")
	const [memo, setMemo] = useState("")
	const [amount, setAmount] = useState("")
	const [error, setError] = useState("")
	const [stage, setStage] = useState<Stage>("compose")
	const [busy, setBusy] = useState(false)
	const [refusal, setRefusal] = useState<string | null>(null)
	const [result, setResult] = useState<SendResult | null>(null)

	const value = Number(amount)

	function review(e: React.FormEvent) {
		e.preventDefault()
		if (!STELLAR_ADDRESS.test(address)) {
			setError("That is not a Stellar address. They are 56 characters and start with G.")
			return
		}
		if (address === mine) {
			setError("That is your own address.")
			return
		}
		if (new TextEncoder().encode(memo.trim()).length > 28) {
			setError("A memo can be 28 characters at most.")
			return
		}
		const problem = refuse(value)
		if (problem) {
			setError(problem)
			return
		}
		setError("")
		setRefusal(null)
		setStage("confirm")
	}

	async function confirm(pin: string) {
		setBusy(true)
		setRefusal(null)
		const said = await sendMoney({
			to: address,
			amount: value,
			asset,
			pin,
			memo: memo.trim(),
		})
		setBusy(false)
		if (said.state === "refused") {
			setRefusal(said.message)
			return
		}
		setResult(said)
		setStage("done")
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="rocket"
				title="Send out"
				sub="Money out to a Stellar address."
			/>

			<div className={`${s.cols} ${s.colsLead}`}>
				<section className={s.card}>
					{stage === "compose" ? (
						<form className={s.form} onSubmit={review}>
							<div className={s.field}>
								<label className={s.label} htmlFor="out-address">
									Stellar address
								</label>
								<input
									id="out-address"
									className="rinde-input"
									value={address}
									onChange={(e) => setAddress(e.target.value.trim().toUpperCase())}
									placeholder="G..."
									autoComplete="off"
									spellCheck={false}
								/>
								<span className={s.hint}>Check it twice. It cannot be undone.</span>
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
									onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
									placeholder="0.00"
								/>
								<span className={s.hint}>{available}</span>
								{choices.length > 1 ? (
									<div className={s.assetPick} role="group" aria-label="What to send">
										{choices.map((code) => (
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
								<label className={s.label} htmlFor="out-memo">
									Memo, if they gave you one
								</label>
								<input
									id="out-memo"
									className="rinde-input"
									value={memo}
									onChange={(e) => setMemo(e.target.value)}
									autoComplete="off"
								/>
								<span className={s.hint}>
									An exchange usually does. Without it they cannot tell it is yours.
								</span>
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
							<PaymentTerms to={address} value={value} asset={asset} memo={memo.trim()} />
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
							<PaymentReceipt
								result={result}
								what={`${written(value, asset)} to ${short(address)}`}
							/>
							<div className={s.actions}>
								<Link to="/wallet" className="btn-secondary">
									See it in Wallet
								</Link>
							</div>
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
										By handle.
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
										MoonPay, sandbox only.
									</div>
								</div>
								<Link to="/arrive#cash-out" className="btn-link">
									Cash out
								</Link>
							</li>
						</ul>
					</section>
				</div>
			</div>
		</div>
	)
}
