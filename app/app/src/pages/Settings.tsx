import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Check, Code2, Copy, ExternalLink, KeyRound, Plus, Trash2 } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import Empty from "../components/app/Empty"
import { usd } from "../lib/money"
import { api, ApiError, ApiUnreachable } from "../lib/api"
import PinGate from "../components/app/PinGate"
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

	/* The account id is needed to confirm a deletion, because the PIN is tied
	   to the exact account it deletes. It comes from the server, not from
	   anything the browser could edit. */
	useEffect(() => {
		if (!online) return
		void api
			.me()
			.then((me) => {
				setAccountId(me.account.id)
				setNews(me.news)
			})
			.catch(() => {
				/* The page works without it. Deleting will simply ask again. */
			})
	}, [online])

	const stellar = chains.find((c) => c.name === "Stellar")
	const [copied, setCopied] = useState(false)
	const [draftName, setDraftName] = useState(name)
	const [saved, setSaved] = useState(false)
	const [tokenLabel, setTokenLabel] = useState("")
	/* Mail and deletion, both read from the server on load. Offline they do
	   not apply: there is no account anywhere to delete or mail. */
	const [news, setNews] = useState(false)
	const [deleting, setDeleting] = useState(false)
	const [deleteProblem, setDeleteProblem] = useState<string | null>(null)
	const [deleteBusy, setDeleteBusy] = useState(false)
	const [accountId, setAccountId] = useState("")
	/* Changing the PIN is a form on this page rather than a page of its own.
	   It is three fields and it closes itself. */
	const [changingPin, setChangingPin] = useState(false)
	const [currentPin, setCurrentPin] = useState("")
	const [nextPin, setNextPin] = useState("")
	const [pinError, setPinError] = useState<string | null>(null)
	const [pinSaving, setPinSaving] = useState(false)
	const [pinDone, setPinDone] = useState(false)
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

	const digits = (value: string) => value.replace(/\D/g, "").slice(0, 6)

	/**
	 * Changes the PIN.
	 *
	 * The old one is required, and a wrong one counts against the lockout the
	 * server keeps. That is the same brake that protects the gate in front of
	 * a payment, so it has to apply here too.
	 */
	async function changePin(ev: React.FormEvent) {
		ev.preventDefault()
		if (nextPin.length < 4) {
			setPinError("Use 4 to 6 digits.")
			return
		}
		setPinSaving(true)
		try {
			await api.changePin(currentPin, nextPin)
			setChangingPin(false)
			setCurrentPin("")
			setNextPin("")
			setPinError(null)
			setPinDone(true)
			window.setTimeout(() => setPinDone(false), 2200)
		} catch (error) {
			setPinError(
				error instanceof Error && error.message ? error.message : "That did not work.",
			)
		} finally {
			setPinSaving(false)
		}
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
			<div className={s.pack}>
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
					<p className={s.cardNote}>
						Asked for every time money moves, on top of signing in.
					</p>

					{changingPin ? (
						<form className={t.nameForm} onSubmit={changePin}>
							<div className={t.nameRow}>
								<input
									className="rinde-input"
									type="password"
									inputMode="numeric"
									autoComplete="current-password"
									placeholder="Current PIN"
									value={currentPin}
									onChange={(e) => setCurrentPin(digits(e.target.value))}
									required
								/>
								<input
									className="rinde-input"
									type="password"
									inputMode="numeric"
									autoComplete="new-password"
									placeholder="New PIN"
									value={nextPin}
									onChange={(e) => setNextPin(digits(e.target.value))}
									required
								/>
							</div>
							{pinError && <p className={s.cardNote}>{pinError}</p>}
							<div className={s.actions}>
								<button type="submit" className="btn-primary" disabled={pinSaving}>
									{pinSaving ? "Saving" : "Save PIN"}
								</button>
								<button
									type="button"
									className="btn-link"
									onClick={() => {
										setChangingPin(false)
										setPinError(null)
									}}
								>
									Cancel
								</button>
							</div>
						</form>
					) : (
						<div className={s.actions}>
							<button
								type="button"
								className="btn-secondary"
								onClick={() => setChangingPin(true)}
								disabled={!online || !pinSet}
							>
								{pinDone ? "PIN changed" : "Change PIN"}
							</button>
						</div>
					)}

					<p className={s.cardNote}>
						{online
							? "Five wrong tries locks the gate for fifteen minutes."
							: "No server here, so the PIN cannot be changed."}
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
						<Empty icon={KeyRound} line="No app holds a pass." />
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
						<Empty icon={Code2} line="No tokens yet." />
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

				{/* --------------------------------------------------------- mail */}
				{online ? (
					<section className={s.card}>
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>Email</h2>
						</div>
						<p className={s.cardNote}>
							Mail about your own account, such as confirming your address,
							always comes. Anything else is off unless you ask for it, and
							every one of those carries a link that stops them.
						</p>
						<ul className={s.list}>
							<li className={s.listRow}>
								<div>
									<div className={s.rowLabel}>Rinde news</div>
									<div className={s.rowMeta}>
										Release notes and product mail. Off by default.
									</div>
								</div>
								<button
									type="button"
									className={news ? s.switchOn : s.switchOff}
									role="switch"
									aria-checked={news}
									aria-label="Rinde news"
									onClick={() => {
										const next = !news
										setNews(next)
										void api.setNews(next).catch(() => setNews(!next))
									}}
								>
									<span className={s.knob} />
								</button>
							</li>
						</ul>
					</section>
				) : null}

				{/* ------------------------------------------------------ custody */}
				<section className={`${s.card} ${s.cardTint}`}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>What custody means here</h2>
					</div>
					<p className={s.cardNote}>
						Rinde holds the key, so there is no phrase to lose. Rinde is not a
						bank and nothing here is insured. This build is testnet, so the{" "}
						{usd(balance)} above is test money.
					</p>
					<p className={s.cardNote}>
						On launch the key is split with threshold signatures, so no single
						machine can sign alone. This testnet build is not that yet: the key is
						generated and held on our own server. It is written here rather than
						implied.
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
								This removes the account, the keys, the sessions, the PIN and
								the history, and lets your handle go so somebody else can take
								it. One row is kept saying a deletion happened and when, with
								nothing in it that names you.
							</p>
							<p className={s.cardNote}>
								It refuses while money is still on chain. Deleting destroys the
								key, so move anything left out first.
							</p>
							{online ? (
								deleting ? (
									<div style={{ marginTop: "var(--s-5)", maxWidth: 340 }}>
										<PinGate
											action="Deleting your account asks for your PIN."
											real
											busy={deleteBusy}
											problem={deleteProblem}
											onCancel={() => setDeleting(false)}
											onConfirm={async (pin) => {
												setDeleteBusy(true)
												setDeleteProblem(null)
												try {
													const { grant } = await api.verifyPin(
														pin,
														"account.delete",
														{ account: accountId },
													)
													await api.deleteAccount(grant)
													resetDemo()
													void navigate("/")
												} catch (problem) {
													if (problem instanceof ApiError)
														setDeleteProblem(problem.message)
													else if (problem instanceof ApiUnreachable)
														setDeleteProblem("Rinde cannot reach the server.")
													else throw problem
												} finally {
													setDeleteBusy(false)
												}
											}}
										/>
									</div>
								) : (
									<div className={s.actions}>
										<button
											type="button"
											className="btn-secondary"
											onClick={() => setDeleting(true)}
										>
											Delete for good
										</button>
									</div>
								)
							) : (
								<div className={s.actions}>
									<button type="button" className="btn-secondary" disabled>
										Delete for good
									</button>
									<span className={s.hint}>
										There is no server here to delete anything from.
									</span>
								</div>
							)}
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
