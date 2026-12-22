import { useEffect, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import Confetti from "../../components/motion/Confetti"
import Icon3D from "../../components/ui/Icon3D"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./AccountReady.module.css"

export default function AccountReady() {
	const navigate = useNavigate()
	const { step, handle, finishOnboarding } = useMockAccount()
	const [ready, setReady] = useState(false)

	useEffect(() => {
		if (step !== "pinSet") return
		// Real flow: Wallet Core provisions key material via Turnkey (MPC/TSS)
		// and derives the Stellar address here (ARCHITECTURE.md section 2.3).
		// The user never sees this as a "wallet setup" step, just a short wait.
		const timer = setTimeout(() => {
			setReady(true)
			finishOnboarding()
		}, 900)
		return () => clearTimeout(timer)
	}, [step, finishOnboarding])

	if (step === "anonymous" || step === "signedUp") {
		return <Navigate to="/signup" replace />
	}

	return (
		<OnboardingCard
			stepIndex={3}
			title={ready ? "You're all set" : "One moment"}
		>
			{!ready ? (
				<div className={styles.loading}>
					<span className={styles.spinner} />
					<p>Setting up your account</p>
				</div>
			) : (
				<>
					{/* The one moment in the whole flow worth marking. */}
					<div className={styles.celebration}>
						<Confetti run={ready} />
						<Icon3D name="star" size={92} className={styles.star} />
					</div>
					<p className={styles.readyBody}>
						<span className={styles.handle}>@{handle}</span> is ready. Your
						balance is empty for now.
					</p>
					<button
						type="button"
						className="btn-primary"
						onClick={() => navigate("/signup/fund")}
					>
						Continue
					</button>
				</>
			)}
		</OnboardingCard>
	)
}
