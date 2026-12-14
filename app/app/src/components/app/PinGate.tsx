import { useState } from "react"
import { ShieldCheck } from "lucide-react"
import s from "../../styles/app-page.module.css"

/* SECURITY.md §2.3. Every screen that moves money asks again, every time.
   This is the lock on the money, not the lock on the app. In the real build
   this is a WebAuthn ceremony or the stored PIN, never a client side check
   like the one below. */

export default function PinGate({
	action,
	onConfirm,
	onCancel,
}: {
	action: string
	onConfirm: () => void
	onCancel: () => void
}) {
	const [pin, setPin] = useState("")
	const [error, setError] = useState<string | null>(null)

	function submit(e: React.FormEvent) {
		e.preventDefault()
		if (pin.length < 4) {
			setError("Enter your PIN to continue.")
			return
		}
		setError(null)
		onConfirm()
	}

	return (
		<form className={s.form} onSubmit={submit}>
			<p className={s.cardNote} style={{ marginTop: 0 }}>
				<ShieldCheck
					size={16}
					strokeWidth={2}
					aria-hidden="true"
					style={{ verticalAlign: "-3px", marginRight: 6 }}
				/>
				{action}
			</p>
			<div className={s.field}>
				<label className={s.label} htmlFor="pin-gate">
					Wallet PIN
				</label>
				<input
					id="pin-gate"
					className="rinde-input"
					type="password"
					inputMode="numeric"
					autoComplete="off"
					autoFocus
					value={pin}
					onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 10))}
				/>
				<span className={s.hint}>
					This build does not check the PIN. The real one gates every signing
					call.
				</span>
			</div>
			{error ? <p className={s.error}>{error}</p> : null}
			<div className={s.actions}>
				<button type="submit" className="btn-primary">
					Confirm
				</button>
				<button type="button" className="btn-link" onClick={onCancel}>
					Back
				</button>
			</div>
		</form>
	)
}
