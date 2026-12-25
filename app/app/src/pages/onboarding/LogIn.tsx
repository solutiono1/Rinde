import { useState } from "react"
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import GoogleMark from "../../components/ui/GoogleMark"
import { useAccount } from "../../providers/AccountProvider"
import { api } from "../../lib/api"
import s from "./auth.module.css"

/* The returning half of the door. Sign up creates an account; this one finds
   one that already exists and re-issues the session.

   The server checks the password and sets the cookie. A wrong password and an
   address nobody has used give the same answer, on purpose, so this page never
   tells anyone whether an address is real. */

/** What came back on the redirect when Google did not finish. */
const GOOGLE_PROBLEMS: Record<string, string> = {
	google_cancelled: "That was cancelled. Nothing happened.",
	google_incomplete: "Google sent us back without a sign in. Try again.",
	google_expired: "That took too long. Start again.",
	google_rejected: "Google would not confirm that account.",
	google_unavailable: "Google sign in is not set up on this build.",
}

export default function LogIn() {
	const navigate = useNavigate()
	/* Back to the page they were sent here from, a payment link most of all. */
	const from = (useLocation().state as { from?: string } | null)?.from ?? "/home"
	const { logIn, step, hydrated, googleReady } = useAccount()
	const [email, setEmail] = useState("")
	const [password, setPassword] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const [params] = useSearchParams()

	if (hydrated && step === "accountReady") {
		return <Navigate to={from} replace />
	}

	/* Google sends people back here with a reason when it did not work out. */
	const fromGoogle = GOOGLE_PROBLEMS[params.get("error") ?? ""] ?? null

	async function withEmail(e: React.FormEvent) {
		e.preventDefault()
		setError(null)
		setBusy(true)
		const problem = await logIn(email.trim().toLowerCase(), password)
		setBusy(false)
		if (problem) {
			setError(problem)
			return
		}
		void navigate(from, { replace: true })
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
				{error || fromGoogle ? (
					<p className={s.error}>
						{error ?? fromGoogle}{" "}
						<Link to="/signup">Create an account</Link>
					</p>
				) : null}
				<button
					type="submit"
					className={`btn-primary ${s.submit}`}
					disabled={busy}
				>
					{busy ? "Signing you in" : "Log in with email"}
				</button>
			</form>

			{/* Only where the server can actually finish it. */}
			{googleReady ? (
				<>
					<p className={s.divider}>or continue with Google</p>
					<div className={s.googleWrap}>
						<a className={s.google} href={api.googleUrl(from)}>
							<span className={s.googleText}>
								<span className={s.googleName}>Continue with Google</span>
							</span>
							<span className={s.googleMark}>
								<GoogleMark size={20} />
							</span>
						</a>
					</div>
				</>
			) : null}
		</OnboardingCard>
	)
}
