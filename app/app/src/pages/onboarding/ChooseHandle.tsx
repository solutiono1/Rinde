import { useEffect, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import OnboardingCard from "../../components/onboarding/OnboardingCard"
import { useMockAccount } from "../../providers/MockAccountProvider"
import { MIN_LENGTH, checkHandle, cleanHandle, suggestHandles } from "../../lib/handle"
import { api } from "../../lib/api"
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
	const { step, claimHandle, online } = useMockAccount()
	const [value, setValue] = useState("")
	const [checking, setChecking] = useState(false)
	const [verdict, setVerdict] = useState<HandleVerdict>({ state: "empty" })
	const [ideas, setIdeas] = useState<string[]>([])
	const [claiming, setClaiming] = useState(false)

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

		if (!online) {
			setChecking(true)
			const timer = setTimeout(() => {
				setVerdict(local)
				setChecking(false)
			}, 320)
			return () => clearTimeout(timer)
		}

		/* One request per pause in typing, and the one before it is dropped,
		   so an answer for an older name can never land on a newer one. */
		setChecking(true)
		const stop = new AbortController()
		const timer = setTimeout(async () => {
			try {
				const reply = await api.checkHandle(value, stop.signal)
				if (stop.signal.aborted) return
				if (reply.state === "free") {
					setVerdict({ state: "free", message: `@${reply.handle} is available.` })
					setIdeas([])
				} else {
					setVerdict({
						state: reply.state === "invalid" ? "invalid" : "taken",
						message: reply.message,
					})
					setIdeas("suggestions" in reply ? reply.suggestions : [])
				}
			} catch (error) {
				if ((error as Error).name === "AbortError") return
				/* The server is the authority, so when it cannot be reached we
				   say that rather than quietly answering for it. */
				setVerdict({
					state: "invalid",
					message: "Cannot check that right now. Try again in a moment.",
				})
				setIdeas([])
			} finally {
				if (!stop.signal.aborted) setChecking(false)
			}
		}, 320)

		return () => {
			clearTimeout(timer)
			stop.abort()
		}
	}, [value, online])

	if (step === "anonymous") {
		return <Navigate to="/signup" replace />
	}

	const free = verdict.state === "free" && !checking

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (!free || claiming) return
		setClaiming(true)
		const result = await claimHandle(value)
		setClaiming(false)
		if (!result.ok) {
			/* Somebody took it in the moment between the check and the claim.
			   That is the unique index doing its job, not a bug, so the screen
			   says so and offers the next names. */
			setVerdict({ state: "taken", message: result.message })
			setIdeas(result.suggestions)
			return
		}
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
				<button
					type="submit"
					className="btn-primary"
					disabled={!free || claiming}
				>
					{claiming ? "Claiming it" : "Continue"}
				</button>
				<p className={styles.note}>
					Your handle works inside Rinde, between Rinde accounts. It is not
					a wallet address and not a domain name.
				</p>
			</form>
		</OnboardingCard>
	)
}
