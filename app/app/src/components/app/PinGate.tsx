import { useState } from "react"
import { ShieldCheck } from "lucide-react"
import s from "../../styles/app-page.module.css"

/* SECURITY.md §2.3. Every screen that moves money asks again, every time.
   This is the lock on the money, not the lock on the app.

   The PIN is handed to the caller rather than checked here, because nothing
   in the browser is allowed to decide that. Online it goes to the server,
   which returns a grant tied to this one action and these exact numbers.
   Offline there is no server to ask, and the hint says so. */

export default function PinGate({
	action,
	onConfirm,
	onCancel,
	real = false,
	busy = false,
	problem = null,
}: {
	action: string
	onConfirm: (pin: string) => void | Promise<void>
	onCancel: () => void
	/** True when a server is actually checking it. */
	real?: boolean
	busy?: boolean
	/** What the server said no to, shown in place of the local message. */
	problem?: string | null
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
		void onConfirm(pin)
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
					{real
						? "Checked on the server. The pass it returns covers this one action only."
						: "This build does not check the PIN. The real one gates every signing call."}
				</span>
			</div>
			{problem ?? error ? <p className={s.error}>{problem ?? error}</p> : null}
			<div className={s.actions}>
				<button type="submit" className="btn-primary" disabled={busy}>
					{busy ? "Working" : "Confirm"}
				</button>
				<button type="button" className="btn-link" onClick={onCancel} disabled={busy}>
					Back
				</button>
			</div>
		</form>
	)
}
