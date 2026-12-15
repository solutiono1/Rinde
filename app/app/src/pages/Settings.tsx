import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { Check, Copy, ExternalLink, Plus, Trash2 } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import { usd } from "../lib/money"
import { api } from "../lib/api"
import s from "../styles/app-page.module.css"
import t from "./Settings.module.css"

/* UX.md §10. Two locks, kept visibly apart: signing in opens the app, the
   PIN moves money. The custody explainer is on the page, not buried in a
   legal document. */

const EXPLORER = "https://stellar.expert/explorer/testnet/account"

const CURRENCIES = ["USD", "NGN", "KES", "GHS", "ZAR", "EUR"]

export default function Settings() {
	const {
		handle,
		name,
		setName,
		authMethod,
		pinSet,
		sessions,
		chains,
		balance,
		hideAmounts,
		toggleHideAmounts,
		displayCurrency,
		setDisplayCurrency,
		agentPasses,
		revokePass,
		accessTokens,
		createToken,
		revokeToken,
		resetDemo,
		signOut: endSession,
		online,
	} = useMockAccount()
	const navigate = useNavigate()

	const stellar = chains.find((c) => c.name === "Stellar")
	const [copied, setCopied] = useState(false)
	const [draftName, setDraftName] = useState(name)
	const [saved, setSaved] = useState(false)
	const [tokenLabel, setTokenLabel] = useState("")
	const [confirmDelete, setConfirmDelete] = useState(false)

	function copyAddress() {
		if (!stellar?.address) return
		navigator.clipboard?.writeText(stellar.address).then(
			() => {
				setCopied(true)
				window.setTimeout(() => setCopied(false), 1600)
			},
			() => setCopied(false),
		)
	}

	function saveName(ev: React.FormEvent) {
		ev.preventDefault()
		setName(draftName.trim())
		setSaved(true)
		window.setTimeout(() => setSaved(false), 1600)
	}

	/* Signing out drops the session cookie and leaves the account where it
	   is, so logging back in finds it. Reset demo is the one that forgets. */
	/* Ends every session on the account, this browser included. One UPDATE on
	   the server, which is what the sessions table is for. */
	async function signOutEverywhere() {
		try {
			await api.logOutEverywhere()
		} catch (error) {
			console.error("Sign out everywhere did not reach the server", error)
		}
		await endSession()
		navigate("/login")
	}

	async function signOut() {
		await endSession()
		navigate("/login")
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="lock"
				title="Settings"
				sub="Your handle, your two locks, and a plain account of what Rinde holds on your behalf."
			/>

			{/* ------------------------------------------------------ profile */}
			<div className={s.cols}>
				<section className={s.card}>
					<div className={t.profile}>
						<span className={t.avatar}>
							{(name || handle || "?").slice(0, 1).toUpperCase()}
						</span>
						<div className={t.profileText}>
							<div className={s.tileTitle}>@{handle || "not set"}</div>
							{stellar?.address ? (
								<div className={s.mono}>
									{stellar.address.slice(0, 10)}…{stellar.address.slice(-8)}
								</div>
							) : null}
						</div>
						{stellar?.address ? (
							<button type="button" className="btn-link" onClick={copyAddress}>
								{copied ? (
									<>
										<Check size={14} strokeWidth={2} aria-hidden="true" /> Copied
									</>
								) : (
									<>
										<Copy size={14} strokeWidth={2} aria-hidden="true" /> Copy
									</>
								)}
							</button>
						) : null}
					</div>

					<form className={t.nameForm} onSubmit={saveName}>
						<div className={s.field}>
							<label className={s.label} htmlFor="set-name">
								Name
							</label>
							<div className={t.nameRow}>
								<input
									id="set-name"
									className="rinde-input"
									value={draftName}
									onChange={(ev) => setDraftName(ev.target.value)}
									placeholder="Solution"
								/>
								<button type="submit" className="btn-secondary">
									{saved ? "Saved" : "Save"}
								</button>
							</div>
							<span className={s.hint}>
								Used to greet you, nothing else. People still send to your handle.
							</span>
						</div>
					</form>
				</section>

				{/* ------------------------------------------------------ account */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Account</h2>
					</div>
					<ul className={s.list}>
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
						<li className={s.listRow}>
							<div>
								<div className={s.rowLabel}>Identity check</div>
								<div className={s.rowMeta}>
									Needed before real money can move in or out. Not started, and
									not needed on testnet.
								</div>
							</div>
							<span className={s.pill}>Not verified</span>
						</li>
						<li className={s.listRow}>
							<div>
								<div className={s.rowLabel}>Display currency</div>
								<div className={s.rowMeta}>
									Changes how amounts are written. Your balance stays in dollars.
								</div>
							</div>
							<select
								className={t.select}
								value={displayCurrency}
								onChange={(ev) => setDisplayCurrency(ev.target.value)}
								aria-label="Display currency"
							>
								{CURRENCIES.map((code) => (
									<option key={code} value={code}>
										{code}
									</option>
								))}
							</select>
						</li>
						<li className={s.listRow}>
							<div>
								<div className={s.rowLabel}>Hide amounts</div>
								<div className={s.rowMeta}>
									Masks every number across the app. Useful on a shared screen.
								</div>
							</div>
							<button
								type="button"
								className={hideAmounts ? s.switchOn : s.switchOff}
								role="switch"
								aria-checked={hideAmounts}
								aria-label="Hide amounts"
								onClick={toggleHideAmounts}
							>
								<span className={s.knob} />
							</button>
						</li>
					</ul>
				</section>

				{/* --------------------------------------------------- money lock */}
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

				{/* ------------------------------------------------- agent passes */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Agent passes</h2>
						<button type="button" className="btn-link" disabled>
							<Plus size={14} strokeWidth={2} aria-hidden="true" />
							Issue a pass
						</button>
					</div>

					{agentPasses.length === 0 ? (
						<p className={s.empty}>No app holds a pass to this account.</p>
					) : (
						<ul className={s.list}>
							{agentPasses.map((pass) => (
								<li key={pass.id} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{pass.app}</div>
										<div className={s.rowMeta}>
											{pass.scope} · since {pass.created}
										</div>
										<div className={s.rowMeta}>
											{pass.cap > 0
												? `Can spend up to ${usd(pass.cap)}, used ${usd(pass.spent)}`
												: "Cannot spend anything"}
										</div>
									</div>
									<div className={s.rowRight}>
										<button
											type="button"
											className="btn-link"
											onClick={() => revokePass(pass.id)}
										>
											<Trash2 size={14} strokeWidth={2} aria-hidden="true" />
											Revoke
										</button>
									</div>
								</li>
							))}
						</ul>
					)}

					<p className={s.cardNote}>
						A pass is a Leash for software. It carries its own cap and dies on its
						own date, so an app never gets your whole balance. Issuing one is off
						until the agent service is live.
					</p>
				</section>

				{/* ------------------------------------------------ access tokens */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Access tokens</h2>
					</div>

					<form
						className={t.nameRow}
						onSubmit={(ev) => {
							ev.preventDefault()
							if (!tokenLabel.trim()) return
							createToken(tokenLabel.trim())
							setTokenLabel("")
						}}
					>
						<input
							className="rinde-input"
							value={tokenLabel}
							onChange={(ev) => setTokenLabel(ev.target.value)}
							placeholder="What it is for"
							aria-label="Token label"
						/>
						<button type="submit" className="btn-secondary">
							Create
						</button>
					</form>

					{accessTokens.length === 0 ? (
						<p className={s.empty}>No tokens yet.</p>
					) : (
						<ul className={s.list}>
							{accessTokens.map((token) => (
								<li key={token.id} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{token.label}</div>
										<div className={s.rowMeta}>
											Created {token.created} · last used {token.lastUsed}
										</div>
									</div>
									<div className={s.rowRight}>
										<button
											type="button"
											className="btn-link"
											onClick={() => revokeToken(token.id)}
										>
											<Trash2 size={14} strokeWidth={2} aria-hidden="true" />
											Revoke
										</button>
									</div>
								</li>
							))}
						</ul>
					)}

					<p className={s.cardNote}>
						Read only in this build. No token here can move money, and the value
						is never shown twice, so there is nothing to copy out yet.
					</p>
				</section>

				{/* ----------------------------------------------------- sessions */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Signed in</h2>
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
					{stellar?.address ? (
						<div className={s.actions}>
							<a
								className="btn-link"
								href={`${EXPLORER}/${stellar.address}`}
								target="_blank"
								rel="noreferrer noopener"
							>
								See the account on Stellar
								<ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
							</a>
						</div>
					) : null}
				</section>

				{/* ------------------------------------------------------ custody */}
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
						deposit, and nothing here is insured. This build runs on Stellar
						testnet, so the {usd(balance)} above is test funds.
					</p>
				</section>

				{/* --------------------------------------------------------- exit */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Leaving</h2>
					</div>
					<div className={s.actions}>
						<button type="button" className="btn-secondary" onClick={signOut}>
							Sign out
						</button>
						{online ? (
							<button
								type="button"
								className="btn-link"
								onClick={signOutEverywhere}
							>
								Sign out everywhere
							</button>
						) : null}
						<button
							type="button"
							className="btn-link"
							onClick={() => setConfirmDelete((v) => !v)}
							aria-expanded={confirmDelete}
						>
							Delete account
						</button>
						<button
							type="button"
							className="btn-link"
							onClick={() => {
								resetDemo()
								navigate("/signup")
							}}
						>
							Reset demo <span className="testnet-tag">Testnet</span>
						</button>
					</div>

					{confirmDelete ? (
						<>
							<p className={s.cardNote}>
								Deleting takes your balance out first, then removes the account
								and the handle. The handle is not reissued. Records we have to
								keep by law stay for as long as the law says, and nothing else
								does.
							</p>
							<div className={s.actions}>
								<button type="button" className="btn-secondary" disabled>
									Delete for good
								</button>
								<span className={s.hint}>
									Off in this build. There is no account service behind it yet.
								</span>
							</div>
						</>
					) : (
						<p className={s.cardNote}>
							Signing out ends the session on this browser. Your account and
							your handle stay where they are.
						</p>
					)}
				</section>
			</div>
		</div>
	)
}
