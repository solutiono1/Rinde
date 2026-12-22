import { useState } from "react"
import { useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./SignUp.module.css"

export default function SignUp() {
	const navigate = useNavigate()
	const { signUp } = useMockAccount()
	const [email, setEmail] = useState("")
	const [password, setPassword] = useState("")
	const [mode, setMode] = useState<"choose" | "email">("choose")

	function continueWithGoogle() {
		// Real flow: Google OAuth code flow -> Auth.js session cookie
		// (SECURITY.md §5). No chain/wallet step here at all.
		signUp("google")
		navigate("/signup/handle")
	}

	function continueWithEmail(e: React.FormEvent) {
		e.preventDefault()
		if (!email || !password) return
		signUp("email")
		navigate("/signup/handle")
	}

	return (
		<OnboardingCard
			stepIndex={0}
			title="Create your Rinde account"
			subtitle="No crypto wallet to set up here — that comes later, and you'll never see a seed phrase."
		>
			{mode === "choose" ? (
				<>
					<button
						type="button"
						className="btn-primary"
						onClick={continueWithGoogle}
					>
						Continue with Google
					</button>
					<button
						type="button"
						className="btn-secondary"
						onClick={() => setMode("email")}
					>
						Continue with email
					</button>
				</>
			) : (
				<form className={styles.form} onSubmit={continueWithEmail}>
					<label className={styles.label}>
						Email
						<input
							className="rinde-input"
							type="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							placeholder="you@example.com"
							required
						/>
					</label>
					<label className={styles.label}>
						Password
						<input
							className="rinde-input"
							type="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							placeholder="At least 12 characters"
							required
						/>
					</label>
					<button type="submit" className="btn-primary">
						Create account
					</button>
					<button
						type="button"
						className="btn-link"
						onClick={() => setMode("choose")}
					>
						← Back
					</button>
				</form>
			)}
		</OnboardingCard>
	)
}
