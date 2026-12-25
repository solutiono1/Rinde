import { useCallback, useEffect, useRef, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import Confetti from "../../components/motion/Confetti"
import Icon3D from "../../components/ui/Icon3D"
import Unreachable from "../../components/app/Unreachable"
import { useAccount } from "../../providers/AccountProvider"
import styles from "./AccountReady.module.css"

/* The wait is real. The server makes the key, opens the Stellar account and
   asks the testnet faucet to fund it, and this page says so when it is done
   and not before. */

export default function AccountReady() {
	const navigate = useNavigate()
	const { step, handle, openAccount } = useAccount()
	const [problem, setProblem] = useState<string | null>(null)
	const opening = useRef(false)

	const open = useCallback(async () => {
		if (opening.current) return
		opening.current = true
		setProblem(null)
		setProblem(await openAccount())
		opening.current = false
	}, [openAccount])

	useEffect(() => {
		if (step === "pinSet" && !problem) void open()
	}, [step, problem, open])

	if (step === "anonymous" || step === "signedUp") {
		return <Navigate to="/signup" replace />
	}
	if (step === "handleSet") {
		return <Navigate to="/signup/pin" replace />
	}
	const ready = step === "accountReady"

	return (
		<OnboardingCard stepIndex={3} title={ready ? "You're all set" : "One moment"}>
			{problem ? (
				<Unreachable line={problem} onRetry={() => void open()} />
			) : !ready ? (
				<div className={styles.loading} role="status">
					<span className={styles.spinner} />
					<p>Opening your account on Stellar</p>
				</div>
			) : (
				<>
					{/* The one moment in the whole flow worth marking. */}
					<div className={styles.celebration}>
						<Confetti run={ready} />
						<Icon3D name="star" size={92} className={styles.star} />
					</div>
					<p className={styles.readyBody}>
						<span className={styles.handle}>@{handle}</span> is ready. Stellar's
						testnet gives every new account some test XLM to try things with.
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
