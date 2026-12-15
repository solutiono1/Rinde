import { useEffect, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import { MIN_LENGTH, checkHandle, cleanHandle } from "../../lib/handle"
import type { HandleVerdict } from "../../lib/handle"
import styles from "./ChooseHandle.module.css"

/* The rules themselves live in lib/handle.ts: a four character floor, a
   charset, the reserved list and the word filter. This page only shows what
   they decided. The availability check is still a fake round trip, so the
   delay reads the way a real lookup will. */

export default function ChooseHandle() {
	const navigate = useNavigate()
	const { step, claimHandle } = useMockAccount()
	const [value, setValue] = useState("")
	const [checking, setChecking] = useState(false)
	const [verdict, setVerdict] = useState<HandleVerdict>({ state: "empty" })

	useEffect(() => {
		const local = checkHandle(value)
		/* Length and spelling are ours to answer at once. Only availability
		   has to go and ask. */
		if (local.state !== "free") {
			setChecking(false)
			setVerdict(local)
			return
		}
		setChecking(true)
		const timer = setTimeout(() => {
			setVerdict(local)
			setChecking(false)
		}, 320)
		return () => clearTimeout(timer)
	}, [value])

	if (step === "anonymous") {
		return <Navigate to="/signup" replace />
	}

	const free = verdict.state === "free" && !checking

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (!free) return
		claimHandle(value)
		navigate("/signup/pin")
	}

	return (
		<OnboardingCard
			stepIndex={1}
			title="Choose your handle"
			subtitle="This is how people send you money. Just @handle, nothing to copy and paste."
		>
			<form className={styles.form} onSubmit={handleSubmit}>
				<div className={styles.inputRow}>
					<span className={styles.at}>@</span>
					<input
						className="rinde-input"
						value={value}
						onChange={(e) => setValue(cleanHandle(e.target.value))}
						placeholder="yourhandle"
						autoComplete="off"
						spellCheck={false}
						minLength={MIN_LENGTH}
						required
					/>
				</div>
				{verdict.state !== "empty" && (
					<p
						className={
							checking
								? styles.statusChecking
								: verdict.state === "free"
									? styles.statusOk
									: verdict.state === "taken"
										? styles.statusTaken
										: styles.statusHint
						}
					>
						{checking ? "Checking availability" : verdict.message}
					</p>
				)}
				<button type="submit" className="btn-primary" disabled={!free}>
					Continue
				</button>
			</form>
		</OnboardingCard>
	)
}
