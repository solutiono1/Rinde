import { useState } from "react"
import { ArrowDownToLine, ArrowUpToLine, Plus, Target } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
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
		earnApy,
		earnedToDate,
		goals,
		createGoal,
		addToGoal,
		roundUp,
		toggleRoundUp,
		earnMore,
		moveToBalance,
		hideAmounts,
	} = useMockAccount()

	const cash = Math.max(0, Math.round((balance - benjiAmount) * 100) / 100)
	const [amount, setAmount] = useState("")
	const [moveError, setMoveError] = useState("")
	/* Online, moving money by hand signs, so it needs the PIN. Offline there
	   is nothing to sign and the field stays out of the way. */
	const [pin, setPin] = useState("")
	const [busy, setBusy] = useState(false)
	const position = fundInfo?.position ?? null
	const needsPin = online && position !== null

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
				sub="Your balance sits in a money market fund and earns while it waits."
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
								{position
									? `after Rinde's ${(position.spreadBps / 100).toFixed(2)}%`
									: "indicative"}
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
						Nothing is locked, and nothing had to be moved here by hand. Money
						that arrives goes to work on its own, and spending redeems only what
						that payment needs, so the rest keeps earning. The rate is the
						fund's and moves with short term interest rates, which means it is
						not a promise.
					</p>
				</section>

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Where your money earns</h2>
					</div>

					<ul className={s.list}>
						{/* What is actually behind the balance, named as it is. On
						    testnet that is a stand-in contract, because BENJI is a real
						    fund on mainnet whose issuer authorizes every holder. Saying
						    "Live" next to Franklin Templeton here would be a lie. */}
						<li className={e.venueRow}>
							<span className={`${s.chip} ${s.chipAccent}`}>
								<Target size={18} strokeWidth={1.75} aria-hidden="true" />
							</span>
							<div>
								<div className={s.rowLabel}>
									{position ? "Rinde fund, testnet" : "BENJI"}
								</div>
								<div className={s.rowMeta}>
									{fundInfo?.note ??
										"Franklin Templeton's tokenized government money market fund, held on Stellar."}
								</div>
							</div>
							<div className={s.rowRight}>
								<span className={`${s.pill} ${position ? s.pillLive : ""}`}>
									{position ? "Live" : "Mainnet"}
								</span>
								<span className="numeric">
									{hideAmounts ? MASK : usd(benjiAmount)}
								</span>
							</div>
						</li>
						<li className={e.venueRow}>
							<span className={s.chip}>
								<Plus size={18} strokeWidth={1.75} aria-hidden="true" />
							</span>
							<div>
								<div className={s.rowLabel}>BENJI</div>
								<div className={s.rowMeta}>
									Franklin Templeton's fund, on mainnet. Its issuer authorizes
									every holder, so Rinde holds it once that is in place.
								</div>
							</div>
							<div className={s.rowRight}>
								<span className={s.pill}>Not yet</span>
							</div>
						</li>
					</ul>
				</section>
			</div>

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
						<div className={e.emptyGoals}>
							<span className={`${s.chip} ${s.chipAccent}`}>
								<Target size={20} strokeWidth={1.75} aria-hidden="true" />
							</span>
							<p className={e.emptyTitle}>No goals yet</p>
							<p className={s.tileSub}>
								Name something you are saving for and put part of your balance
								behind it.
							</p>
							<button
								type="button"
								className="btn-primary"
								onClick={() => setGoalOpen(true)}
							>
								Create a goal
							</button>
						</div>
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
				</section>
			</div>
		</div>
	)
}
