import { useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./SetupPin.module.css"

const biometricAvailable =
	typeof window !== "undefined" && "PublicKeyCredential" in window

export default function SetupPin() {
	const navigate = useNavigate()
	const { step, setPin: commitPin } = useMockAccount()
	const [mode, setMode] = useState<"choose" | "pin">(
		biometricAvailable ? "choose" : "pin",
	)
	const [pin, setPinValue] = useState("")
	const [confirmPin, setConfirmPin] = useState("")
	const [error, setError] = useState<string | null>(null)

	if (step === "anonymous") {
		return <Navigate to="/signup" replace />
	}
	if (step === "signedUp") {
		return <Navigate to="/signup/handle" replace />
	}

	function registerBiometric() {
		// Real flow: WebAuthn registration ceremony (SimpleWebAuthn), stores a
		// device-bound credential. This gate is separate from login — it's
		// required before any signing call, every time (SECURITY.md §2.3).
		commitPin()
		navigate("/signup/ready")
	}

	function handlePinSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (pin.length < 6) {
			setError("Use at least 6 digits.")
			return
		}
		if (pin !== confirmPin) {
			setError("PINs don't match.")
			return
		}
		setError(null)
		commitPin()
		navigate("/signup/ready")
	}

	return (
		<OnboardingCard
			stepIndex={2}
			title="Set up your wallet PIN"
			subtitle="This confirms it's really you every time you move money. It's separate from signing in — think of it as the lock on the money itself, not the app."
		>
			{mode === "choose" ? (
				<>
					<button
						type="button"
						className="btn-primary"
						onClick={registerBiometric}
					>
						Use Face ID / fingerprint
					</button>
					<button
						type="button"
						className="btn-secondary"
						onClick={() => setMode("pin")}
					>
						Use a PIN instead
					</button>
				</>
			) : (
				<form className={styles.form} onSubmit={handlePinSubmit}>
					<label className={styles.label}>
						Choose a PIN (6+ digits)
						<input
							className="rinde-input"
							type="password"
							inputMode="numeric"
							pattern="[0-9]*"
							value={pin}
							onChange={(e) =>
								setPinValue(e.target.value.replace(/\D/g, "").slice(0, 10))
							}
							placeholder="••••••"
							required
						/>
					</label>
					<label className={styles.label}>
						Confirm PIN
						<input
							className="rinde-input"
							type="password"
							inputMode="numeric"
							pattern="[0-9]*"
							value={confirmPin}
							onChange={(e) =>
								setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 10))
							}
							placeholder="••••••"
							required
						/>
					</label>
					{error && <p className={styles.error}>{error}</p>}
					<button type="submit" className="btn-primary">
						Set PIN
					</button>
					{biometricAvailable && (
						<button
							type="button"
							className="btn-link"
							onClick={() => setMode("choose")}
						>
							← Use biometric instead
						</button>
					)}
				</form>
			)}
		</OnboardingCard>
	)
}
