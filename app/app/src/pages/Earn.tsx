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
import Unreachable from "../components/app/Unreachable"
import ProjectionChart from "../components/app/ProjectionChart"
import { MASK, amount as written } from "../lib/money"
import s from "../styles/app-page.module.css"
import e from "./Earn.module.css"

/* The earn side of UX.md. Money moves between cash and the fund, nothing is
   locked, and every rate on this page is marked as published by the fund. */

export default function Earn() {
	const {
		money,
		cash,
		earning,
		refresh,
		fundInfo,
		loan,
		borrowAgainst,
		repayLoan,
		rate,
		pending,
		earned,
		earnMore,
		moveToBalance,
		saveFundSettings,
		resetFundSettings,
		hideAmounts,
	} = useAccount()

	const [amount, setAmount] = useState("")
	const [moveError, setMoveError] = useState("")
	const [loanAmount, setLoanAmount] = useState("")
	const [loanPin, setLoanPin] = useState("")
	const [loanError, setLoanError] = useState("")
	const [loanBusy, setLoanBusy] = useState(false)
	/* Moving money by hand signs, so it needs the PIN. */
	const [pin, setPin] = useState("")
	const [busy, setBusy] = useState(false)
	const open = loan?.available ? loan : null

	async function moveLoanBy(direction: "borrow" | "repay" | "clear") {
		/* Clearing names no amount on purpose. Interest accrues every
		   second, so paying exactly what this screen says leaves a few
		   stroops behind and the loan never actually closes. The server
		   sends a little over and the pool refunds the difference. */
		const asked = direction === "clear" ? "all" : Number(loanAmount)
		if (asked !== "all" && (!Number.isFinite(asked) || asked <= 0)) {
			setLoanError("Enter an amount above zero.")
			return
		}
		setLoanBusy(true)
		setLoanError("")
		const said =
			direction === "borrow"
				? await borrowAgainst(asked as number, loanPin)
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

	const venueRows = fundInfo?.venues ?? []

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

	async function move(direction: "in" | "out") {
		const value = Number(amount)
		if (!Number.isFinite(value) || value <= 0) {
			setMoveError("Enter an amount above zero.")
			return
		}
		if (direction === "in" && value > cash) {
			setMoveError(`You have ${written(cash, "XLM")} in cash.`)
			return
		}
		if (direction === "out" && value > earning) {
			setMoveError(`You have ${written(earning, "XLM")} earning.`)
			return
		}
		if (!pin) {
			setMoveError("Confirm with your PIN.")
			return
		}
		setMoveError("")
		setBusy(true)
		const problem =
			direction === "in"
				? await earnMore(value, pin)
				: await moveToBalance(value, pin)
		setBusy(false)
		setPin("")
		if (problem) {
			setMoveError(problem)
			return
		}
		setAmount("")
	}

	const shown = (value: number, asset: "XLM" | "USDC") =>
		hideAmounts ? MASK : written(value, asset)

	if (money !== "ready") {
		return (
			<div className={s.page}>
				<PageHead icon="3d-coin" title="Earn" sub="Your balance earns while it waits." />
				{money === "unreadable" ? (
					<Unreachable
						line="Your balance could not be read just now. Your money has not moved."
						onRetry={() => void refresh()}
					/>
				) : (
					<p className={s.rowMeta} role="status">
						Reading your balance off Stellar.
					</p>
				)}
			</div>
		)
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="3d-coin"
				title="Earn"
				sub={
					activeVenue?.key === "blend"
						? "Your balance is lent out against collateral and earns while it waits."
						: "Your balance is put to work and earns while it waits."
				}
			/>

			{/* ------------------------------------------------ earn balance */}
			<div className={`${s.cols} ${s.colsLead}`}>
				<section className={s.card}>
					<div className={e.balanceTop}>
						<div>
							<span className={s.label}>Earning</span>
							<div className={`numeric ${e.balance}`}>
								{shown(earning, "XLM")}
							</div>
						</div>
						<span className={e.apy}>
							{rate === null ? "Rate not read yet" : `${(rate * 100).toFixed(2)}% a year`}
							<span className={e.apyNote}>
								{/* A spread of zero is worth saying out loud. Printing
								    "after Rinde's 0.00%" invites the question of what the
								    cut is, when the answer is that there is not one. */}
								{!position
									? ""
									: position.spreadBps > 0
										? `after Rinde's ${(position.spreadBps / 100).toFixed(2)}%`
										: "Rinde takes none of it"}
							</span>
						</span>
					</div>

					<div className={e.statRow}>
						{/* Blend folds interest into the position itself, so there
						    is no running total on the chain to read. What it is
						    worth now, less what we put in, is that total, and it
						    is only shown once there is a deposit of ours to
						    measure against. Nothing recorded is not zero earned. */}
						{earned !== null ? (
							<div className={e.stat}>
								<span className={s.label}>Earned with Rinde</span>
								<span className="numeric">{shown(earned, "XLM")}</span>
							</div>
						) : pending > 0 ? (
							<div className={e.stat}>
								<span className={s.label}>Earned since your last move</span>
								<span className="numeric">{shown(pending, "XLM")}</span>
							</div>
						) : null}
						<div className={e.stat}>
							<span className={s.label}>In cash</span>
							<span className="numeric">{shown(cash, "XLM")}</span>
						</div>
					</div>

					<div className={e.moveBox}>
						<label className={s.label} htmlFor="earn-amount">
							Amount in XLM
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
						{position ? (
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
						Money that arrives starts earning by itself. The rate is the
						venue's, so it moves. What secures a loan stays until the loan is
						paid back.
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
						    later. */}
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
											{shown(earning, "XLM")}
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
								{shown(Number(open.debt), "USDC")}
							</div>
						</div>
						<div className={e.loanRight}>
							<span className={s.label}>You can borrow</span>
							<div className="numeric">
								{shown(Number(open.borrowable), "USDC")}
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
							<button
								type="button"
								className="btn-secondary"
								onClick={() => moveLoanBy("clear")}
								disabled={loanBusy || Number(open.debt) <= 0}
							>
								<Undo2 size={16} strokeWidth={2} aria-hidden="true" />
								Clear it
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
						leaves, and it gathers interest until you pay it back. Rinde stops at{" "}
						{(open.maxLtv * 100).toFixed(0)}% of what you hold, under the pool's own
						limit. If XLM falls far enough, the pool can still sell some of yours
						to cover the loan.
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

			{/* A testnet pool can quote hundreds of percent a year. Drawing ten
			    years of that would be a picture of nothing. */}
			{rate !== null && rate > 0 && rate <= 0.25 && earning > 0 ? (
				<section className={s.card}>
					<ProjectionChart principal={earning} rate={rate} />
				</section>
			) : null}

			<div className={s.cols}>
				{/* ------------------------------------------------------- rules */}

				<section className={s.card}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Rules</h2>
					</div>

					<ul className={s.list}>
						<li className={s.listRow}>
							<div>
								<div className={s.rowLabel}>Put spare cash to work</div>
								<div className={s.rowMeta}>
									Runs when you open Rinde.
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
