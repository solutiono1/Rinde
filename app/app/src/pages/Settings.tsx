import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Check, Copy, ExternalLink } from "lucide-react"
import { messageFor, useAccount } from "../providers/AccountProvider"
import PageHead from "../components/app/PageHead"
import { ACCOUNT } from "../lib/money"
import { api } from "../lib/api"
import PinGate from "../components/app/PinGate"
import s from "../styles/app-page.module.css"
import t from "./Settings.module.css"
import { useRates } from "../providers/RatesProvider"

/* UX.md §10. Two locks, kept visibly apart: signing in opens the app, the
   PIN moves money. The custody explainer is on the page, not buried in a
   legal document. */


/**
 * What each currency is called, for the people who use it.
 *
 * Only the ones the price source actually carries are listed here, and the
 * picker shows the intersection of this and what the server offers, so a
 * currency can never appear with no rate behind it.
 */
const CURRENCY_NAMES: Record<string, string> = {
	usd: "US dollar",
	eur: "Euro",
	gbp: "British pound",
	ngn: "Nigerian naira",
	kes: "Kenyan shilling",
	ghs: "Ghanaian cedi",
	zar: "South African rand",
	ars: "Argentine peso",
	brl: "Brazilian real",
	inr: "Indian rupee",
	php: "Philippine peso",
	idr: "Indonesian rupiah",
	pkr: "Pakistani rupee",
	bdt: "Bangladeshi taka",
	mxn: "Mexican peso",
	try: "Turkish lira",
	vnd: "Vietnamese dong",
	egp: "Egyptian pound",
	ugx: "Ugandan shilling",
	aed: "UAE dirham",
	cad: "Canadian dollar",
	aud: "Australian dollar",
	jpy: "Japanese yen",
}

export default function Settings() {
	const { currency, setCurrency, currencies, source } = useRates()
	const {
		handle,
		name,
		saveName: keepName,
		authMethod,
		pinSet,
		address,
		hideAmounts,
		toggleHideAmounts,
		forget,
		signOut: endSession,
	} = useAccount()
	const navigate = useNavigate()

	/* The account id is needed to confirm a deletion, because the PIN is tied
	   to the exact account it deletes. It comes from the server, not from
	   anything the browser could edit. */
	useEffect(() => {
		void api
			.me()
			.then((me) => {
				setAccountId(me.account.id)
				setNews(me.news)
			})
			.catch(() => {
				/* The page works without it. Deleting will simply ask again. */
			})
	}, [])

	const [copied, setCopied] = useState(false)
	const [draftName, setDraftName] = useState(name)
	const [saved, setSaved] = useState(false)
	const [nameError, setNameError] = useState<string | null>(null)
	/* Mail and deletion, both read from the server on load. */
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
		if (!address) return
		navigator.clipboard?.writeText(address).then(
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

	async function saveName(ev: React.FormEvent) {
		ev.preventDefault()
		const problem = await keepName(draftName.trim())
		setNameError(problem)
		if (problem) return
		setSaved(true)
		window.setTimeout(() => setSaved(false), 1600)
	}

	/* Ends every session on the account, this browser included. One UPDATE on
	   the server, which is what the sessions table is for. */
	async function signOutEverywhere() {
		try {
			await api.logOutEverywhere()
		} catch (error) {
			console.error("Sign out everywhere did not reach the server", error)
		}
		await endSession()
		void navigate("/login")
	}

	async function signOut() {
		await endSession()
		void navigate("/login")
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
							{address ? (
								<a
									className={s.mono}
									href={`${ACCOUNT}/${address}`}
									target="_blank"
									rel="noreferrer noopener"
								>
									{address.slice(0, 10)}…{address.slice(-8)}{" "}
									<ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
								</a>
							) : null}
						</div>
						{address ? (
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
									placeholder="Your name"
								/>
								<button type="submit" className="btn-secondary">
									{saved ? "Saved" : "Save"}
								</button>
							</div>
							<span className={s.hint}>
								Used to greet you, nothing else. People still send to your handle.
							</span>
							{nameError ? <p className={s.error}>{nameError}</p> : null}
						</div>
					</form>
				</section>

				{/* ------------------------------------------------------ account */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Money</h2>
					</div>
					<ul className={s.list}>
						<li className={s.listRow}>
							<div>
								<label className={s.rowLabel} htmlFor="currency">
									Show amounts in
								</label>
								<div className={s.rowMeta}>
									Balances read in this currency, with what you hold
									underneath. Testnet holdings, real market rate
									{source ? ` from ${source === "coingecko" ? "CoinGecko" : source}` : ""}.
								</div>
							</div>
							<select
								id="currency"
								className={t.select}
								value={currency}
								onChange={(e) => setCurrency(e.target.value)}
								disabled={currencies.length === 0}
							>
								{(currencies.length > 0 ? currencies : [currency]).map((code) => (
									<option key={code} value={code}>
										{code.toUpperCase()}
										{CURRENCY_NAMES[code] ? ` ${CURRENCY_NAMES[code]}` : ""}
									</option>
								))}
							</select>
						</li>
					</ul>
				</section>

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
								disabled={!pinSet}
							>
								{pinDone ? "PIN changed" : "Change PIN"}
							</button>
						</div>
					)}

					<p className={s.cardNote}>
						Five wrong tries locks the gate for fifteen minutes.
					</p>
				</section>

				{/* --------------------------------------------------------- mail */}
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

				{/* ------------------------------------------------------ custody */}
				<section className={`${s.card} ${s.cardTint}`}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>What custody means here</h2>
					</div>
					<p className={s.cardNote}>
						Rinde holds the key, so there is no phrase to lose. Rinde is not a
						bank and nothing here is insured. This build runs on testnet, so
						everything in it is test money.
					</p>
					<p className={s.cardNote}>
						The key is made and held on Rinde's own server, encrypted. Splitting it
						so no single machine can sign alone has to happen before real money,
						and it is not built yet.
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
						<button type="button" className="btn-link" onClick={signOutEverywhere}>
							Sign out everywhere
						</button>
						<button
							type="button"
							className="btn-link"
							onClick={() => setConfirmDelete((v) => !v)}
							aria-expanded={confirmDelete}
						>
							Delete account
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
							{deleting ? (
									<div style={{ marginTop: "var(--s-5)", maxWidth: 340 }}>
										<PinGate
											action="Deleting your account asks for your PIN."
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
													forget()
													void navigate("/")
												} catch (problem) {
													setDeleteProblem(messageFor(problem))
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
