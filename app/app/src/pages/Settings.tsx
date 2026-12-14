import { useNavigate } from "react-router-dom"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import s from "../styles/app-page.module.css"

/* UX.md §10. Two locks, kept visibly apart: signing in opens the app, the
   PIN moves money. The custody explainer is on the page, not buried in a
   legal document. */

export default function Settings() {
	const { handle, authMethod, pinSet, sessions, resetDemo } = useMockAccount()
	const navigate = useNavigate()

	return (
		<div className={s.page}>
			<PageHead
				icon="lock"
				title="Settings"
				sub="Your handle, your two locks, and a plain account of what Rinde holds on your behalf."
			/>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Account</h2>
				</div>
				<ul className={s.list}>
					<li className={s.listRow}>
						<div>
							<div className={s.rowLabel}>Handle</div>
							<div className={s.rowMeta}>How people send to you.</div>
						</div>
						<span className={s.amount}>@{handle || "not set"}</span>
					</li>
					<li className={s.listRow}>
						<div>
							<div className={s.rowLabel}>Sign in</div>
							<div className={s.rowMeta}>
								This opens the app. It does not move money.
							</div>
						</div>
						<span className={s.amount}>
							{authMethod === "google"
								? "Google"
								: authMethod === "email"
									? "Email and password"
									: "Not set"}
						</span>
					</li>
				</ul>
			</section>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Money lock</h2>
					<span className={`${s.pill} ${pinSet ? s.pillLive : s.pillWarn}`}>
						{pinSet ? "On" : "Not set"}
					</span>
				</div>
				<p className={s.empty}>
					Your PIN or biometric is asked for every time money moves, on top of
					signing in. These are two different locks on purpose, and changing one
					does not change the other.
				</p>
				<div className={s.actions}>
					<button type="button" className="btn-secondary" disabled>
						Change PIN
					</button>
					<button type="button" className="btn-link" disabled>
						Re-register biometric
					</button>
				</div>
				<p className={s.cardNote}>
					Both are off in this build because there is no account service behind
					them yet.
				</p>
			</section>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Sessions</h2>
				</div>
				<ul className={s.list}>
					{sessions.map((session) => (
						<li key={session.id} className={s.listRow}>
							<div>
								<div className={s.rowLabel}>{session.device}</div>
								<div className={s.rowMeta}>
									{session.where} · {session.lastSeen}
								</div>
							</div>
							<span className={`${s.pill} ${session.current ? s.pillLive : ""}`}>
								{session.current ? "This one" : "Signed in"}
							</span>
						</li>
					))}
				</ul>
			</section>

			<section className={`${s.card} ${s.cardTint}`}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>What custody means here</h2>
				</div>
				<p className={s.empty}>
					Rinde holds the keys to your account, so there is no phrase for you to
					lose. The key is never whole in one place: it is split with threshold
					signatures, and a signature needs more than one share to exist. That
					is a real trade. You get recovery and a normal sign in, and you are
					trusting us with custody. Rinde is not a bank, your balance is not a
					deposit, and nothing here is insured.
				</p>
			</section>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Demo</h2>
				</div>
				<p className={s.empty}>
					Clear the prototype state and start from an empty account.
				</p>
				<div className={s.actions}>
					<button
						type="button"
						className="btn-secondary"
						onClick={() => {
							resetDemo()
							navigate("/")
						}}
					>
						Reset this demo
					</button>
				</div>
			</section>
		</div>
	)
}
