import { useState } from "react"
import {
	ArrowDownToLine,
	ArrowUpToLine,
	HandCoins,
	Plus,
	Target,
	Undo2,
} from "lucide-react"
import { useAccount } from "../providers/AccountProvider"
import PageHead from "../components/app/PageHead"
import Empty from "../components/app/Empty"
import ProjectionChart from "../components/app/ProjectionChart"
import { MASK, usd } from "../lib/money"
import s from "../styles/app-page.module.css"
import e from "./Earn.module.css"

/* The earn side of UX.md. Money moves between cash and the fund, nothing is
   locked, and every rate on this page is marked as published by the fund. */

export default function Earn() {
	const {
		online,
		balance,
		benjiAmount,
		fundInfo,
		loan,
		borrowAgainst,
		repayLoan,
		earnApy,
		earnedToDate,
		goals,
		createGoal,
		addToGoal,
		roundUp,
		toggleRoundUp,
		earnMore,
		moveToBalance,
		saveFundSettings,
		resetFundSettings,
		hideAmounts,
	} = useAccount()

	const cash = Math.max(0, Math.round((balance - benjiAmount) * 100) / 100)
	const [amount, setAmount] = useState("")
	const [moveError, setMoveError] = useState("")
	const [loanAmount, setLoanAmount] = useState("")
	const [loanPin, setLoanPin] = useState("")
	const [loanError, setLoanError] = useState("")
	const [loanBusy, setLoanBusy] = useState(false)
	/* Online, moving money by hand signs, so it needs the PIN. Offline there
	   is nothing to sign and the field stays out of the way. */
	const [pin, setPin] = useState("")
	const [busy, setBusy] = useState(false)
	const open = loan?.available ? loan : null

	async function moveLoanBy(direction: "borrow" | "repay") {
		const asked = Number(loanAmount)
		if (!Number.isFinite(asked) || asked <= 0) {
			setLoanError("Enter an amount above zero.")
			return
		}
		setLoanBusy(true)
		setLoanError("")
		const said =
			direction === "borrow"
				? await borrowAgainst(asked, loanPin)
				: await repayLoan(asked, loanPin)
		setLoanBusy(false)
		if (said) {
			setLoanError(said)
			return
		}
		setLoanAmount("")
		setLoanPin("")
	}

	const position = fundInfo?.position ?? null
	const needsPin = online && position !== null

	/* Offline there is no server to list venues, so one honest row stands in
	   for the list rather than a guess at what the server would have said. */
	const venueRows = fundInfo?.venues ?? [
		{
			key: "benji" as const,
			label: "BENJI",
			kind: "Money market fund",
			asset: "BENJI",
			configured: false,
			active: true,
			note: "Franklin Templeton's tokenized government money market fund, held on Stellar. Demo numbers here, with no server behind them.",
		},
	]

	const activeVenue = venueRows.find((venue) => venue.active) ?? null
	const settings = fundInfo?.settings ?? null
	const limits = fundInfo?.limits ?? null
	const [floatText, setFloatText] = useState("")
	const [minimumText, setMinimumText] = useState("")
	const [keepError, setKeepError] = useState("")
	const [keepSaved, setKeepSaved] = useState(false)
	const [keepBusy, setKeepBusy] = useState(false)

	const saveKeep = async () => {
		setKeepError("")
		setKeepSaved(false)
		const nextFloat = Number(floatText === "" ? (settings?.float ?? 0) : floatText)
		const nextMinimum = Number(
			minimumText === "" ? (settings?.minimum ?? 0) : minimumText,
		)
		if (!(nextFloat > 0) || !(nextMinimum > 0)) {
			setKeepError("Both have to be above zero.")
			return
		}
		setKeepBusy(true)
		const said = await saveFundSettings(nextFloat, nextMinimum)
		setKeepBusy(false)
		if (said) {
			setKeepError(said)
			return
		}
		setFloatText("")
		setMinimumText("")
		setKeepSaved(true)
	}

	const [goalOpen, setGoalOpen] = useState(false)
	const [goalName, setGoalName] = useState("")
	const [goalTarget, setGoalTarget] = useState("")
	const [goalError, setGoalError] = useState("")

	async function move(direction: "in" | "out") {
		const value = Number(amount)
		if (!Number.isFinite(value) || value <= 0) {
			setMoveError("Enter an amount above zero.")
			return
		}
		if (direction === "in" && value > cash) {
			setMoveError(`You have ${usd(cash)} in cash.`)
			return
		}
		if (direction === "out" && value > benjiAmount) {
			setMoveError(`You have ${usd(benjiAmount)} in the fund.`)
			return
		}
		if (needsPin && !pin) {
			setMoveError("Confirm with your PIN.")
			return
		}
		setMoveError("")
		setBusy(true)
		const problem =
			direction === "in"
				? await earnMore(value, pin || undefined)
				: await moveToBalance(value, pin || undefined)
		setBusy(false)
		setPin("")
		if (problem) {
			setMoveError(problem)
			return
		}
		setAmount("")
	}

	function submitGoal(ev: React.FormEvent) {
		ev.preventDefault()
		const target = Number(goalTarget)
		if (!goalName.trim()) {
			setGoalError("Give the goal a name.")
			return
		}
		if (!Number.isFinite(target) || target <= 0) {
			setGoalError("Enter a target above zero.")
			return
		}
		setGoalError("")
		createGoal(goalName.trim(), target)
		setGoalName("")
		setGoalTarget("")
		setGoalOpen(false)
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="3d-coin"
				title="Earn"
				sub={
					activeVenue?.key === "blend"
						? "Your balance is lent out against collateral and earns while it waits."
						: "Your balance sits in a money market fund and earns while it waits."
				}
			/>

			{/* ------------------------------------------------ earn balance */}
			<div className={`${s.cols} ${s.colsLead}`}>
				<section className={s.card}>
					<div className={e.balanceTop}>
						<div>
							<span className={s.label}>Earning</span>
							<div className={`numeric ${e.balance}`}>
								{hideAmounts ? MASK : usd(benjiAmount)}
							</div>
						</div>
						<span className={e.apy}>
							{(earnApy * 100).toFixed(2)}% a year
							<span className={e.apyNote}>
								{/* A spread of zero is worth saying out loud. Printing
								    "after Rinde's 0.00%" invites the question of what the
								    cut is, when the answer is that there is not one. */}
								{!position
									? "indicative"
									: position.spreadBps > 0
										? `after Rinde's ${(position.spreadBps / 100).toFixed(2)}%`
										: "Rinde takes none of it"}
							</span>
						</span>
					</div>

					<div className={e.statRow}>
						<div className={e.stat}>
							<span className={s.label}>Earned so far</span>
							<span className="numeric">
								{hideAmounts ? MASK : usd(earnedToDate)}
							</span>
						</div>
						<div className={e.stat}>
							<span className={s.label}>In cash</span>
							<span className="numeric">{hideAmounts ? MASK : usd(cash)}</span>
						</div>
					</div>

					<div className={e.moveBox}>
						<label className={s.label} htmlFor="earn-amount">
							Amount
						</label>
						<div className={e.moveRow}>
							<input
								id="earn-amount"
								className="rinde-input"
								inputMode="decimal"
								placeholder="0.00"
								value={amount}
								onChange={(ev) => setAmount(ev.target.value)}
							/>
							<button
								type="button"
								className="btn-primary"
								onClick={() => move("in")}
								disabled={busy}
							>
								<ArrowDownToLine size={16} strokeWidth={2} aria-hidden="true" />
								Earn more
							</button>
							<button
								type="button"
								className="btn-secondary"
								onClick={() => move("out")}
								disabled={busy}
							>
								<ArrowUpToLine size={16} strokeWidth={2} aria-hidden="true" />
								Move to balance
							</button>
						</div>
						{needsPin ? (
							<div className={e.pinRow}>
								<label className={s.label} htmlFor="earn-pin">
									PIN
								</label>
								<input
									id="earn-pin"
									className="rinde-input"
									type="password"
									inputMode="numeric"
									autoComplete="off"
									placeholder="••••"
									value={pin}
									onChange={(ev) => setPin(ev.target.value)}
								/>
							</div>
						) : null}
						{moveError ? <p className={s.error}>{moveError}</p> : null}
					</div>

					<p className={s.cardNote}>
						Nothing is locked. Money that arrives starts earning, and spending
						redeems only what that payment needs. The rate is the fund's, so it
						moves.
					</p>
				</section>

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Where your money earns</h2>
					</div>

					<ul className={s.list}>
						{/* Every venue the server knows about, named as it is, with the
						    one in use marked. Two of the three cannot take money today
						    and the rows say so rather than leaving it to be found out
						    later. Offline there is no server to ask, so the page falls
						    back to the one row it can honestly show. */}
						{venueRows.map((venue) => (
							<li key={venue.key} className={e.venueRow}>
								<span
									className={`${s.chip} ${venue.active ? s.chipAccent : ""}`}
								>
									{venue.active ? (
										<Target size={18} strokeWidth={1.75} aria-hidden="true" />
									) : (
										<Plus size={18} strokeWidth={1.75} aria-hidden="true" />
									)}
								</span>
								<div>
									<div className={s.rowLabel}>{venue.label}</div>
									<div className={s.rowMeta}>{venue.note}</div>
								</div>
								<div className={s.rowRight}>
									<span
										className={`${s.pill} ${venue.active ? s.pillLive : ""}`}
									>
										{venue.active
											? "In use"
											: venue.configured
												? "Ready"
												: "Not yet"}
									</span>
									{venue.active ? (
										<span className="numeric">
											{hideAmounts ? MASK : usd(benjiAmount)}
										</span>
									) : (
										<span className={s.rowMeta}>{venue.kind}</span>
									)}
								</div>
							</li>
						))}
					</ul>
				</section>
			</div>

			{open ? (
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Borrow against it</h2>
						<span className={s.rowMeta}>
							{(open.rateBps / 100).toFixed(2)}% a year
						</span>
					</div>

					<div className={e.loanTop}>
						<div>
							<span className={s.label}>Owed</span>
							<div className="numeric">
								{hideAmounts ? MASK : usd(Number(open.debt))}
							</div>
						</div>
						<div className={e.loanRight}>
							<span className={s.label}>You can borrow</span>
							<div className="numeric">
								{hideAmounts ? MASK : usd(Number(open.borrowable))}
							</div>
						</div>
					</div>

					<div
						className={e.meter}
						role="img"
						aria-label={`Using ${(open.ltv * 100).toFixed(1)} percent of a ${(
							open.maxLtv * 100
						).toFixed(0)} percent limit`}
					>
						<div
							className={e.meterFill}
							style={{
								width: `${Math.min(100, (open.ltv / open.maxLtv) * 100).toFixed(1)}%`,
							}}
						/>
					</div>
					<p className={e.meterNote}>
						{(open.ltv * 100).toFixed(1)}% of your {(open.maxLtv * 100).toFixed(0)}%
						limit
					</p>

					<div className={e.moveBox}>
						<label className={s.label} htmlFor="loan-amount">
							Amount in {open.asset}
						</label>
						<div className={e.moveRow}>
							<input
								id="loan-amount"
								className="rinde-input"
								inputMode="decimal"
								placeholder="0.00"
								value={loanAmount}
								onChange={(ev) => setLoanAmount(ev.target.value)}
							/>
							<button
								type="button"
								className="btn-primary"
								onClick={() => moveLoanBy("borrow")}
								disabled={loanBusy}
							>
								<HandCoins size={16} strokeWidth={2} aria-hidden="true" />
								Borrow
							</button>
							<button
								type="button"
								className="btn-secondary"
								onClick={() => moveLoanBy("repay")}
								disabled={loanBusy || Number(open.debt) <= 0}
							>
								<Undo2 size={16} strokeWidth={2} aria-hidden="true" />
								Pay back
							</button>
						</div>
						<div className={e.pinRow}>
							<label className={s.label} htmlFor="loan-pin">
								PIN
							</label>
							<input
								id="loan-pin"
								className="rinde-input"
								type="password"
								inputMode="numeric"
								autoComplete="off"
								placeholder="••••"
								value={loanPin}
								onChange={(ev) => setLoanPin(ev.target.value)}
							/>
						</div>
						{loanError ? <p className={s.error}>{loanError}</p> : null}
					</div>

					<p className={s.cardNote}>
						Your balance stays where it is and keeps earning. Only the loan
						leaves, so you are not selling anything to spend. Rinde stops at{" "}
						{(open.maxLtv * 100).toFixed(0)}% of what you hold, well under the
						pool's own limit, because a loan near that limit is one bad day from
						being closed out.
					</p>
				</section>
			) : loan && !loan.available ? (
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Borrow against it</h2>
					</div>
					<p className={s.cardNote}>{loan.why}</p>
				</section>
			) : null}

			<section className={s.card}>
				<ProjectionChart
					principal={benjiAmount > 0 ? benjiAmount : 100}
					rate={earnApy}
				/>
			</section>

			<div className={s.cols}>
				{/* -------------------------------------------------------- goals */}
				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Goals</h2>
						{goals.length > 0 && !goalOpen ? (
							<button
								type="button"
								className="btn-link"
								onClick={() => setGoalOpen(true)}
							>
								<Plus size={14} strokeWidth={2} aria-hidden="true" />
								New goal
							</button>
						) : null}
					</div>

					{goals.length === 0 && !goalOpen ? (
						<Empty icon={Target} line="No goals yet.">
							<button
								type="button"
								className="btn-primary"
								onClick={() => setGoalOpen(true)}
							>
								Create a goal
							</button>
						</Empty>
					) : null}

					{goalOpen ? (
						<form className={s.form} onSubmit={submitGoal}>
							<div className={s.field}>
								<label className={s.label} htmlFor="goal-name">
									What for
								</label>
								<input
									id="goal-name"
									className="rinde-input"
									value={goalName}
									onChange={(ev) => setGoalName(ev.target.value)}
									placeholder="Rent buffer"
								/>
							</div>
							<div className={s.field}>
								<label className={s.label} htmlFor="goal-target">
									Target
								</label>
								<input
									id="goal-target"
									className="rinde-input"
									inputMode="decimal"
									value={goalTarget}
									onChange={(ev) => setGoalTarget(ev.target.value)}
									placeholder="500.00"
								/>
							</div>
							{goalError ? <p className={s.error}>{goalError}</p> : null}
							<div className={s.actions}>
								<button type="submit" className="btn-primary">
									Save goal
								</button>
								<button
									type="button"
									className="btn-link"
									onClick={() => {
										setGoalOpen(false)
										setGoalError("")
									}}
								>
									Cancel
								</button>
							</div>
						</form>
					) : null}

					{goals.length > 0 ? (
						<ul className={s.list}>
							{goals.map((g) => (
								<li key={g.id} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{g.name}</div>
										<div className={s.rowMeta}>
											{hideAmounts ? MASK : `${usd(g.saved)} of ${usd(g.target)}`}
										</div>
										<span className={s.bar}>
											<span
												className={s.barFill}
												style={{
													width: `${Math.min(100, (g.saved / g.target) * 100)}%`,
												}}
											/>
										</span>
									</div>
									<div className={s.rowRight}>
										<button
											type="button"
											className="btn-link"
											onClick={() => addToGoal(g.id, 10)}
										>
											Add 10.00
										</button>
									</div>
								</li>
							))}
						</ul>
					) : null}
				</section>

				{/* ------------------------------------------------------- rules */}

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Rules</h2>
					</div>

					<ul className={s.list}>
						<li className={s.listRow}>
							<div>
								<div className={s.rowLabel}>Round up and save</div>
								<div className={s.rowMeta}>
									Round every payment up to the next dollar and put the difference
									behind a goal. Needs card spending, which is not in this build.
								</div>
							</div>
							<div className={s.rowRight}>
								<button
									type="button"
									className={roundUp ? s.switchOn : s.switchOff}
									role="switch"
									aria-checked={roundUp}
									aria-label="Round up and save"
									onClick={toggleRoundUp}
								>
									<span className={s.knob} />
								</button>
							</div>
						</li>
						<li className={s.listRow}>
							<div>
								<div className={s.rowLabel}>Move spare cash into the fund</div>
								<div className={s.rowMeta}>
									Already on. Anything that lands in your balance starts earning
									the same day.
								</div>
							</div>
							<div className={s.rowRight}>
								<span className={`${s.pill} ${s.pillLive}`}>On</span>
							</div>
						</li>
					</ul>

					{/* Rinde picked these two to begin with. They are yours now: how
					    much stays liquid is a preference, not an engineering
					    constant. The floor is not a preference, because Stellar
					    closes an account that cannot cover its own reserve. */}
					{settings && limits ? (
						<div className={e.keep}>
							<div className={s.rowLabel}>What stays in cash</div>
							<div className={e.keepFields}>
								<label className={s.field}>
									<span className={s.label}>Keep back</span>
									<input
										className="rinde-input"
										inputMode="decimal"
										value={floatText}
										placeholder={settings.float.toString()}
										onChange={(event) => setFloatText(event.target.value)}
									/>
								</label>
								<label className={s.field}>
									<span className={s.label}>Smallest move</span>
									<input
										className="rinde-input"
										inputMode="decimal"
										value={minimumText}
										placeholder={settings.minimum.toString()}
										onChange={(event) => setMinimumText(event.target.value)}
									/>
								</label>
							</div>
							<div className={s.actions}>
								<button
									type="button"
									className="btn-secondary"
									onClick={() => void saveKeep()}
									disabled={keepBusy}
								>
									{keepBusy ? "Saving" : "Save"}
								</button>
								{settings.chosen ? (
									<button
										type="button"
										className="btn-link"
										onClick={() => void resetFundSettings()}
									>
										Back to {fundInfo?.defaults.float ?? 2} and{" "}
										{fundInfo?.defaults.minimum ?? 1}
									</button>
								) : null}
							</div>
							{keepError ? <p className={s.error}>{keepError}</p> : null}
							{keepSaved && !keepError ? (
								<p className={s.hint}>Saved.</p>
							) : null}
							<p className={s.hint}>
								Between {limits.float.min} and {limits.float.max} stays liquid
								for fees. Nothing under the smaller number moves at all.
							</p>
						</div>
					) : null}
				</section>
			</div>
		</div>
	)
}
