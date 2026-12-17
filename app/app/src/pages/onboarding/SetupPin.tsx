import { useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./SetupPin.module.css"

/**
 * The second lock.
 *
 * Signing in gets you into Rinde. This is what lets anything move, and it is
 * checked on the server on the signing call itself, not here. The screen's job
 * is to take it once and never hold on to it.
 *
 * There was a Face ID button here that only ever opened the PIN form. A
 * device gate on top of the PIN is the plan, but offering it before it exists
 * is a promise the product cannot keep, so the screen asks for the PIN and
 * says plainly that the rest comes later.
 */

const MIN = 4
const MAX = 6

export default function SetupPin() {
	const navigate = useNavigate()
	const { step, setPin: commitPin } = useMockAccount()
	const [pin, setPinValue] = useState("")
	const [confirmPin, setConfirmPin] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [saving, setSaving] = useState(false)

	if (step === "anonymous") {
		return <Navigate to="/signup" replace />
	}
	if (step === "signedUp") {
		return <Navigate to="/signup/handle" replace />
	}

	const digits = (value: string) => value.replace(/\D/g, "").slice(0, MAX)

	async function handlePinSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (pin.length < MIN) {
			setError(`Use ${MIN} to ${MAX} digits.`)
			return
		}
		if (pin !== confirmPin) {
			setError("Those do not match.")
			return
		}

		setSaving(true)
		/* The server has the last word on whether a PIN is good enough. It
		   turns down the ones everybody tries first, and its sentence is the
		   one shown. */
		const problem = await commitPin(pin)
		setSaving(false)
		if (problem) {
			setError(problem)
			return
		}
		setError(null)
		navigate("/signup/ready")
	}

	return (
		<OnboardingCard
			stepIndex={2}
			title="Set your PIN"
			subtitle="A second lock, on the money rather than the app. You will use it every time you move money."
		>
			<form className={styles.form} onSubmit={handlePinSubmit}>
					<label className={styles.label}>
						Choose a PIN
						<input
							className="rinde-input"
							type="password"
							inputMode="numeric"
							pattern="[0-9]*"
							autoComplete="new-password"
							value={pin}
							onChange={(e) => setPinValue(digits(e.target.value))}
							placeholder="••••"
							required
						/>
					</label>
					<label className={styles.label}>
						Again
						<input
							className="rinde-input"
							type="password"
							inputMode="numeric"
							pattern="[0-9]*"
							autoComplete="new-password"
							value={confirmPin}
							onChange={(e) => setConfirmPin(digits(e.target.value))}
							placeholder="••••"
							required
						/>
					</label>
					{error && <p className={styles.error}>{error}</p>}
					<button type="submit" className="btn-primary" disabled={saving}>
						{saving ? "Setting your PIN" : "Set PIN"}
					</button>
					<p className={styles.note}>
						{MIN} to {MAX} digits. Not your birthday, and not 1234. Face ID on
						top of it comes later.
					</p>
			</form>
		</OnboardingCard>
	)
}
