import { useState } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import GoogleMark from "../../components/ui/GoogleMark"
import { useMockAccount } from "../../providers/MockAccountProvider"
import { listKnownAccounts } from "../../lib/session"
import s from "./auth.module.css"

/* The returning half of the door. Sign up creates an account; this one finds
   one that already exists and re-issues the session.

   There is no account server yet, so "already exists" means an account opened
   in this browser, which is what the directory in lib/session.ts holds. The
   real version checks the password or the Google token first and the rest of
   this page is unchanged. */

export default function LogIn() {
	const navigate = useNavigate()
	const { logIn, step, hydrated } = useMockAccount()
	const [email, setEmail] = useState("")
	const [password, setPassword] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [known] = useState(() => listKnownAccounts())
	const lastGoogle = known.find((a) => a.method === "google") ?? known[0] ?? null

	if (hydrated && step === "accountReady") {
		return <Navigate to="/home" replace />
	}

	function signIn(address: string) {
		if (logIn(address)) {
			navigate("/home")
			return true
		}
		return false
	}

	function withEmail(e: React.FormEvent) {
		e.preventDefault()
		if (!signIn(email.trim().toLowerCase())) {
			setError("No account here with that address yet.")
		}
	}

	return (
		<OnboardingCard
			stepIndex={0}
			title="Log in"
			subtitle="Welcome back. Sign in to your Rinde account."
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
						autoComplete="current-password"
						value={password}
						onChange={(e) => setPassword(e.target.value)}
						placeholder="Your password"
						required
					/>
				</label>
				{error ? (
					<p className={s.error}>
						{error} <Link to="/signup">Create an account</Link>
					</p>
				) : null}
				<button type="submit" className={`btn-primary ${s.submit}`}>
					Log in with email
				</button>
			</form>

			<p className={s.divider}>or continue with Google</p>

			<div className={s.googleWrap}>
				{lastGoogle ? (
					<button
						type="button"
						className={s.google}
						onClick={() => signIn(lastGoogle.email)}
					>
						<span className={s.googleText}>
							<span className={s.googleName}>
								Continue as {lastGoogle.name || `@${lastGoogle.handle}`}
							</span>
							<span className={s.googleEmail}>{lastGoogle.email}</span>
						</span>
						<span className={s.googleMark}>
							<GoogleMark size={20} />
						</span>
					</button>
				) : (
					<button
						type="button"
						className={s.google}
						onClick={() => navigate("/signup")}
					>
						<span className={s.googleText}>
							<span className={s.googleName}>Continue with Google</span>
						</span>
						<span className={s.googleMark}>
							<GoogleMark size={20} />
						</span>
					</button>
				)}
			</div>

		</OnboardingCard>
	)
}
