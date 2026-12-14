import { useEffect, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./ChooseHandle.module.css"

// Handles that read as "taken" in this mock check. Real version is a live
// lookup against Rinde's handle registry (PRD.md §4).
const TAKEN_HANDLES = new Set(["rinde", "admin", "support", "jules"])

export default function ChooseHandle() {
	const navigate = useNavigate()
	const { step, claimHandle } = useMockAccount()
	const [value, setValue] = useState("")
	const [checking, setChecking] = useState(false)
	const [available, setAvailable] = useState<boolean | null>(null)

	useEffect(() => {
		if (!value) {
			setAvailable(null)
			return
		}
		setChecking(true)
		const timer = setTimeout(() => {
			setAvailable(!TAKEN_HANDLES.has(value.toLowerCase()))
			setChecking(false)
		}, 350)
		return () => clearTimeout(timer)
	}, [value])

	if (step === "anonymous") {
		return <Navigate to="/signup" replace />
	}

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (!available) return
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
						onChange={(e) =>
							setValue(e.target.value.replace(/[^a-z0-9_]/gi, "").toLowerCase())
						}
						placeholder="yourhandle"
						maxLength={20}
						required
					/>
				</div>
				{value && (
					<p
						className={
							checking
								? styles.statusChecking
								: available
									? styles.statusOk
									: styles.statusTaken
						}
					>
						{checking
							? "Checking availability…"
							: available
								? `@${value} is available`
								: `@${value} is taken`}
					</p>
				)}
				<button
					type="submit"
					className="btn-primary"
					disabled={!available || checking}
				>
					Continue
				</button>
			</form>
		</OnboardingCard>
	)
}
