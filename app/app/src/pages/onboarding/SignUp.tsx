import { useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import GoogleMark from "../../components/ui/GoogleMark"
import { useMockAccount } from "../../providers/MockAccountProvider"
import s from "./auth.module.css"

/* Pagor's shape: the fields first, the primary button under them, Google
   after a labelled rule. The flow behind it is unchanged, step one of four. */

export default function SignUp() {
	const navigate = useNavigate()
	const { signUp, step, hydrated, googleSignInUrl } = useMockAccount()
	const [email, setEmail] = useState("")
	const [password, setPassword] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)

	/* Already signed in on this browser, so there is nothing to create. */
	if (hydrated && step === "accountReady") {
		return <Navigate to="/home" replace />
	}

	/* A full navigation, not a fetch: Google has to see the browser, and the
	   session cookie comes back on the redirect to us. */
	async function withGoogle() {
		if (googleSignInUrl) {
			window.location.href = googleSignInUrl
			return
		}
		await signUp("google")
		navigate("/signup/handle")
	}

	async function withEmail(e: React.FormEvent) {
		e.preventDefault()
		if (password.length < 12) {
			setError("Use at least 12 characters.")
			return
		}
		setError(null)
		setBusy(true)
		const problem = await signUp("email", email.trim().toLowerCase(), password)
		setBusy(false)
		if (problem) {
			setError(problem)
			return
		}
		navigate("/signup/handle")
	}

	return (
		<OnboardingCard
			stepIndex={0}
			title="Create your account"
			subtitle="No wallet to set up, and no seed phrase to write down."
		>
			<form className={s.form} onSubmit={withEmail}>
				<label className={s.field}>
					<span className={s.label}>Email</span>
					<input
						className="rinde-input"
						type="email"
						autoComplete="email"
						value={email}
						onChange={(e) => setEmail(e.target.value)}
						placeholder="you@example.com"
						required
					/>
				</label>
				<label className={s.field}>
					<span className={s.label}>Password</span>
					<input
						className="rinde-input"
						type="password"
						autoComplete="new-password"
						value={password}
						onChange={(e) => setPassword(e.target.value)}
						placeholder="At least 12 characters"
						required
					/>
				</label>
				{error ? <p className={s.error}>{error}</p> : null}
				<button
					type="submit"
					className={`btn-primary ${s.submit}`}
					disabled={busy}
				>
					{busy ? "Creating your account" : "Create account"}
				</button>
			</form>

			<p className={s.divider}>or continue with Google</p>

			<button
				type="button"
				className={s.google}
				onClick={withGoogle}
				disabled={busy}
			>
				<span className={s.googleText}>
					<span className={s.googleName}>Continue with Google</span>
				</span>
				<span className={s.googleMark}>
					<GoogleMark size={20} />
				</span>
			</button>

		</OnboardingCard>
	)
}
