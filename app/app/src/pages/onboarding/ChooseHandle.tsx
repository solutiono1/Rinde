import { useEffect, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import { MIN_LENGTH, checkHandle, cleanHandle, suggestHandles } from "../../lib/handle"
import type { HandleVerdict } from "../../lib/handle"
import styles from "./ChooseHandle.module.css"

/* The rules themselves live in lib/handle.ts: a four character floor, a
   charset, the reserved list, the word filter and the registry. This page only
   shows what they decided. The availability check is still a fake round trip,
   so the delay reads the way a real lookup will.

   A handle is unique across Rinde, which means it is scarce: once somebody
   holds a name, nobody else can. A dead end is a bad screen, so a taken name
   comes back with three near misses that are actually free, which is how every
   name service worth using handles it. */

export default function ChooseHandle() {
	const navigate = useNavigate()
	const { step, claimHandle } = useMockAccount()
	const [value, setValue] = useState("")
	const [checking, setChecking] = useState(false)
	const [verdict, setVerdict] = useState<HandleVerdict>({ state: "empty" })
	const [ideas, setIdeas] = useState<string[]>([])

	useEffect(() => {
		const local = checkHandle(value)
		/* Length and spelling are ours to answer at once. Only availability
		   has to go and ask. */
		if (local.state !== "free") {
			setChecking(false)
			setVerdict(local)
			setIdeas(local.state === "taken" ? suggestHandles(value) : [])
			return
		}
		setIdeas([])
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
				{ideas.length > 0 && !checking && (
					<div className={styles.ideas}>
						<p className={styles.ideasLead}>These are free:</p>
						<div className={styles.ideaRow}>
							{ideas.map((idea) => (
								<button
									key={idea}
									type="button"
									className={styles.idea}
									onClick={() => setValue(idea)}
								>
									@{idea}
								</button>
							))}
						</div>
					</div>
				)}
				<button type="submit" className="btn-primary" disabled={!free}>
					Continue
				</button>
				<p className={styles.note}>
					Your handle works inside Rinde, between Rinde accounts. It is not
					a wallet address and not a domain name.
				</p>
			</form>
		</OnboardingCard>
	)
}
