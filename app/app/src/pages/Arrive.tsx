import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { QRCodeSVG } from "qrcode.react"
import {
	Banknote,
	Building2,
	Check,
	Copy,
	Inbox,
	Link2,
	QrCode,
	RefreshCw,
	Wallet,
} from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import Empty from "../components/app/Empty"
import {
	api,
	ApiError,
	ApiUnreachable,
	type ArrivalRow,
	type CashOutRow,
	type DoorsFromServer,
	type OfframpFromServer,
} from "../lib/api"
import { units, usd } from "../lib/money"
import s from "../styles/app-page.module.css"
import a from "./Arrive.module.css"

/* UX.md §8, both directions. In on the left tab, out on the right, the way
   Talise splits a ramps page. Every door says plainly how far it is built. */

type Side = "in" | "out"

function when(iso: string) {
	const then = new Date(iso).getTime()
	const seconds = Math.max(0, Math.round((Date.now() - then) / 1000))
	if (seconds < 60) return "just now"
	const minutes = Math.round(seconds / 60)
	if (minutes < 60) return `${minutes}m ago`
	const hours = Math.round(minutes / 60)
	if (hours < 24) return `${hours}h ago`
	return `${Math.round(hours / 24)}d ago`
}

export default function Arrive() {
	const { online, chains, balance, cashOut } = useMockAccount()
	const live = chains.filter((c) => c.status === "live")

	const [side, setSide] = useState<Side>(() =>
		window.location.hash === "#cash-out" ? "out" : "in",
	)
	const [copied, setCopied] = useState(false)
	const [showQr, setShowQr] = useState(false)

	/* Doors and arrivals come off the server. Offline the page falls back to
	   the Stellar address the provider holds, and says there is nothing
	   behind it, rather than running a timer that pretends. */
	const [doors, setDoors] = useState<DoorsFromServer | null>(null)
	const [picked, setPicked] = useState<string>(live[0]?.name ?? "Stellar")
	const [arrivals, setArrivals] = useState<ArrivalRow[] | null>(null)
	const [checking, setChecking] = useState(false)
	const [checkNote, setCheckNote] = useState("")
	const loaded = useRef(false)

	const [outAmount, setOutAmount] = useState("")
	const [outError, setOutError] = useState("")
	const [outRef, setOutRef] = useState("")

	/* The offramp. Loaded when the out tab is first opened, because most
	   visits to this page are to add money and the limits call costs a
	   request to MoonPay. */
	const [offramp, setOfframp] = useState<OfframpFromServer | null>(null)
	const [outBusy, setOutBusy] = useState(false)
	const [pending, setPending] = useState<CashOutRow | null>(null)
	const [outPin, setOutPin] = useState("")
	const offrampLoaded = useRef(false)
	const returned = useRef(false)

	const door = doors?.doors.find((d) => d.label === picked) ?? null
	const fallback = chains.find((c) => c.name === picked)
	const address = door?.address ?? fallback?.address ?? ""
	const chainName = door?.label ?? fallback?.name ?? "Stellar"

	/* Asking the chains is a read, so the screen can do it on open. That is
	   the whole difference from the old tracker: the rows come from what the
	   watchers found, not from a clock. */
	const check = useCallback(async () => {
		if (!online) return
		setChecking(true)
		try {
			const said = await api.checkArrivals()
			setArrivals(said.arrivals)
			const trouble = said.checked.filter((report) => !report.ok)
			setCheckNote(
				trouble.length
					? `${trouble.map((report) => report.chain).join(", ")} could not be read.`
					: "",
			)
		} catch {
			setCheckNote("Could not reach the server.")
		} finally {
			setChecking(false)
		}
	}, [online])

	useEffect(() => {
		if (!online || loaded.current) return
		loaded.current = true
		void (async () => {
			try {
				const [theirDoors, theirArrivals] = await Promise.all([
					api.doors(),
					api.arrivals(),
				])
				setDoors(theirDoors)
				setArrivals(theirArrivals.arrivals)
				setPicked(theirDoors.doors[0]?.label ?? "Stellar")
			} catch {
				/* Leave the fallback in place and say nothing. The address card
				   still works off the provider. */
			}
			void check()
		})()
	}, [online, check])

	function copy() {
		if (!address) return
		navigator.clipboard?.writeText(address).then(
			() => {
				setCopied(true)
				window.setTimeout(() => setCopied(false), 1600)
			},
			() => setCopied(false),
		)
	}

	const readOfframp = useCallback(async () => {
		try {
			const said = await api.offramp()
			setOfframp(said)
			/* A sale left mid-flight is the one thing worth surfacing without
			   being asked, because MoonPay drops it after 48 hours. */
			setPending(said.cashOuts.find((row) => row.state === "awaiting_deposit") ?? null)
			return said
		} catch {
			setOfframp(null)
			return null
		}
	}, [])

	useEffect(() => {
		if (!online || side !== "out" || offrampLoaded.current) return
		offrampLoaded.current = true
		void readOfframp()
	}, [online, side, readOfframp])

	/**
	 * Coming back from MoonPay.
	 *
	 * They put the deposit address and its tag on the redirect, so the
	 * browser is the only thing that sees them first. Hand them to the
	 * server once, then let the URL go back to being clean.
	 */
	useEffect(() => {
		if (!online || returned.current) return
		const params = new URLSearchParams(window.location.search)
		const id = params.get("cashOut")
		if (!id) return
		returned.current = true
		setSide("out")

		void (async () => {
			const address = params.get("depositWalletAddress")
			const transactionId = params.get("transactionId")
			try {
				if (address && transactionId) {
					const said = await api.cashOutDepositAddress(
						id,
						transactionId,
						address,
						params.get("depositWalletAddressTag"),
					)
					setPending(said.cashOut)
				} else {
					/* They came back without finishing. The row is still
					   quoted and MoonPay may yet send a webhook. */
					const said = await api.cashOut(id)
					setPending(said.cashOut.state === "awaiting_deposit" ? said.cashOut : null)
				}
			} catch (error) {
				setOutError(error instanceof ApiError ? error.message : "Could not read that sale.")
			}
			await readOfframp()
			window.history.replaceState({}, "", window.location.pathname)
		})()
	}, [online, readOfframp])

	async function submitCashOut(ev: React.FormEvent) {
		ev.preventDefault()
		const value = Number(outAmount)
		if (!Number.isFinite(value) || value <= 0) {
			setOutError("Enter an amount above zero.")
			return
		}

		/* Offline there is no MoonPay and no money, so the demo path stands
		   in and says so on the row it writes. */
		if (!online) {
			if (value > balance) {
				setOutError(`You have ${usd(balance)}.`)
				return
			}
			setOutError("")
			setOutRef(cashOut(value, "MoonPay"))
			setOutAmount("")
			return
		}

		setOutError("")
		setOutBusy(true)
		try {
			const said = await api.startCashOut(value.toFixed(7), "usd")
			/* A full navigation, not a popup. MoonPay's flow is long enough
			   that a blocked window would be the thing people hit. */
			window.location.assign(said.url)
		} catch (error) {
			setOutBusy(false)
			if (error instanceof ApiError) setOutError(error.message)
			else if (error instanceof ApiUnreachable) setOutError("Rinde cannot reach the server.")
			else throw error
		}
	}

	/** The one step that spends, so the one step behind the PIN. */
	async function sendDeposit(ev: React.FormEvent) {
		ev.preventDefault()
		if (!pending) return
		setOutError("")
		setOutBusy(true)
		try {
			const { grant } = await api.verifyPin(outPin, "moonpay.deposit", {
				cashOut: pending.id,
			})
			const said = await api.cashOutDeposit(pending.id, grant)
			setOutRef(said.hash)
			setPending(null)
			setOutPin("")
			await readOfframp()
		} catch (error) {
			if (error instanceof ApiError) setOutError(error.message)
			else if (error instanceof ApiUnreachable) setOutError("Rinde cannot reach the server.")
			else throw error
		} finally {
			setOutBusy(false)
		}
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="3d-coin"
				title="Add money and cash out"
				sub="Money in, and money back out."
			/>

			<div className={a.tabs} role="tablist" aria-label="Direction">
				<button
					type="button"
					role="tab"
					aria-selected={side === "in"}
					className={side === "in" ? a.tabOn : a.tab}
					onClick={() => setSide("in")}
				>
					Add money
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={side === "out"}
					className={side === "out" ? a.tabOn : a.tab}
					onClick={() => setSide("out")}
				>
					Cash out
				</button>
			</div>

			{side === "in" ? (
				<>
					{/* ------------------------------------------------- doors */}
					<section className={s.card}>
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>How it arrives</h2>
						</div>
						<ul className={s.list}>
							<li className={a.doorRow}>
								<span className={`${s.chip} ${s.chipAccent}`}>
									<Wallet size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>From another chain</div>
									<div className={s.rowMeta}>
										Send to the address below.
									</div>
								</div>
								<span className={`${s.pill} ${s.pillLive}`}>Live</span>
							</li>
							<li className={a.doorRow}>
								<span className={s.chip}>
									<Building2 size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>Bank transfer or card</div>
									<div className={s.rowMeta}>
										Through MoonPay. Sandbox only.
									</div>
								</div>
								<span className={`${s.pill} ${s.pillWarn}`}>Sandbox</span>
							</li>
							<li className={a.doorRow}>
								<span className={s.chip}>
									<Link2 size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>Connect a wallet</div>
									<div className={s.rowMeta}>
										Straight from a wallet you hold.
									</div>
								</div>
								<span className={s.pill}>Not yet</span>
							</li>
						</ul>
					</section>

					{/* ----------------------------------------------- address */}
					{address ? (
						<section className={`${s.card} ${s.cardTint}`}>
							<div className={s.cardHead}>
								<h2 className={s.cardTitle}>Your {chainName} address</h2>
								<div className={a.addressActions}>
									<button type="button" className="btn-link" onClick={copy}>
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
									<button
										type="button"
										className="btn-link"
										onClick={() => setShowQr((v) => !v)}
										aria-expanded={showQr}
									>
										<QrCode size={14} strokeWidth={2} aria-hidden="true" />
										{showQr ? "Hide QR" : "Show QR"}
									</button>
								</div>
							</div>

							{doors && doors.doors.length > 1 ? (
								<div className={a.doorPick} role="tablist" aria-label="Chain">
									{doors.doors.map((d) => (
										<button
											key={d.chain}
											type="button"
											role="tab"
											aria-selected={d.label === picked}
											className={d.label === picked ? a.doorOn : a.door}
											onClick={() => {
												setPicked(d.label)
												setShowQr(false)
											}}
										>
											{d.label}
										</button>
									))}
								</div>
							) : null}

							<p className={s.mono}>{address}</p>

							{showQr ? (
								<div className={a.qr}>
									<span className={a.qrPad}>
									<QRCodeSVG
										value={address}
										size={168}
										level="M"
										marginSize={2}
										bgColor="#ffffff"
										fgColor="#101510"
										title={`${chainName} address for Rinde`}
									/>
									</span>
									<p className={s.hint}>
										Scan it from the wallet you are sending from.
									</p>
								</div>
							) : null}

							<p className={s.cardNote}>
								{door && door.chain !== "stellar"
									? door.crosses
										? `${door.asset} on ${chainName} only. It crosses to Stellar through ${doors?.corridor.name ?? "Circle"}.`
										: `Rinde cannot move money off ${chainName} yet. Use another chain for now.`
									: `Supported ${chainName} assets only. Anything else is lost.`}
							</p>
							{online ? (
								<div className={s.actions}>
									<button
										type="button"
										className="btn-secondary"
										onClick={() => void check()}
										disabled={checking}
									>
										<RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
										{checking ? "Looking" : "Check now"}
									</button>
								</div>
							) : null}
						</section>
					) : null}

					{/* ----------------------------------------------- tracker */}
					{online ? (
						<section className={s.card}>
							<div className={s.cardHead}>
								<h2 className={s.cardTitle}>Arrivals</h2>
								{arrivals && arrivals.length ? (
									<span className={s.rowMeta}>
										{arrivals.filter((row) => !row.done).length} open
									</span>
								) : null}
							</div>

							{arrivals === null ? (
								<p className={s.rowMeta}>Looking.</p>
							) : arrivals.length === 0 ? (
								<Empty icon={Inbox} line="Nothing has arrived yet.">
									<p className={s.hint}>
										Send to the address above and it shows up here.
									</p>
								</Empty>
							) : (
								<ul className={s.list}>
									{arrivals.map((row) => (
										<li key={row.id} className={s.listRow}>
											<div>
												<div className={s.rowLabel}>
													<span className="numeric">
														{units(Number(row.amount))}
													</span>{" "}
													{row.asset} from {row.chainLabel}
												</div>
												<div className={s.rowMeta}>
													{when(row.updatedAt)} · {row.detail}
												</div>
											</div>
											<span
												className={`${s.pill} ${
													row.state === "done"
														? s.pillLive
														: row.state === "blocked"
															? s.pillWarn
															: ""
												}`}
											>
												{row.stage}
											</span>
										</li>
									))}
								</ul>
							)}

							{checkNote ? <p className={s.cardNote}>{checkNote}</p> : null}
						</section>
					) : null}
				</>
			) : (
				<>
					{/* ---------------------------------------------- cash out */}
					<section className={s.card} id="cash-out">
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>Cash out</h2>
							{/* In XLM when there is a server, because the field below is
							    in XLM and two units in one card is a trap. */}
							<span className="numeric">
								{online ? `${units(balance)} XLM` : usd(balance)} available
							</span>
						</div>

						{online && offramp && !offramp.configured ? (
							<p className={s.rowMeta}>
								Cashing out is not switched on here. It needs MoonPay sandbox
								keys.
							</p>
						) : pending ? (
							/* MoonPay named an address. This is the only step
							   that spends, so it is the only one behind the PIN. */
							<form className={s.form} onSubmit={sendDeposit}>
								<p className={s.rowMeta}>
									MoonPay is waiting for{" "}
									<span className="numeric">{units(Number(pending.amount))}</span>{" "}
									{pending.asset}. Confirm and Rinde sends it.
								</p>
								<div className={s.field}>
									<label className={s.label} htmlFor="out-pin">
										PIN
									</label>
									<input
										id="out-pin"
										className="rinde-input"
										inputMode="numeric"
										autoComplete="off"
										value={outPin}
										onChange={(ev) => setOutPin(ev.target.value)}
										placeholder="••••"
									/>
								</div>
								{outError ? <p className={s.error}>{outError}</p> : null}
								<div className={s.actions}>
									<button type="submit" className="btn-primary" disabled={outBusy}>
										{outBusy ? "Sending" : "Send it"}
									</button>
								</div>
							</form>
						) : (
							<form className={s.form} onSubmit={submitCashOut}>
								<div className={s.field}>
									<label className={s.label} htmlFor="out-amount">
										Amount{online && offramp ? ` in ${offramp.asset}` : ""}
									</label>
									<input
										id="out-amount"
										className="rinde-input"
										inputMode="decimal"
										value={outAmount}
										onChange={(ev) => setOutAmount(ev.target.value)}
										placeholder="0.00"
									/>
									{online && offramp ? (
										<span className={s.hint}>
											{/* Rounded up, so the number shown is always one
											    MoonPay will accept. */}
											MoonPay takes{" "}
											{units(Math.ceil(offramp.limits.minimum * 100) / 100)} to{" "}
											{units(offramp.limits.maximum)} {offramp.asset} at a
											time. Your bank details go to them, not to Rinde.
										</span>
									) : null}
								</div>
								{outError ? <p className={s.error}>{outError}</p> : null}
								<div className={s.actions}>
									<button type="submit" className="btn-primary" disabled={outBusy}>
										{outBusy
											? "Opening MoonPay"
											: online
												? "Continue on MoonPay"
												: "Cash out"}
									</button>
								</div>
							</form>
						)}

						{outRef ? (
							<p className={s.cardNote}>
								Sent. Reference <span className={s.mono}>{outRef}</span>
							</p>
						) : null}
					</section>

					{/* ------------------------------------------- past sales */}
					{online && offramp?.configured ? (
						<section className={s.card}>
							<div className={s.cardHead}>
								<h2 className={s.cardTitle}>Cash outs</h2>
								<span className={`${s.pill} ${s.pillWarn}`}>Sandbox</span>
							</div>

							{offramp.cashOuts.length === 0 ? (
								<Empty icon={Banknote} line="You have not cashed out yet." />
							) : (
								<ul className={s.list}>
									{offramp.cashOuts.map((row) => (
										<li key={row.id} className={s.listRow}>
											<div>
												<div className={s.rowLabel}>
													<span className="numeric">
														{units(Number(row.amount))}
													</span>{" "}
													{row.asset} to {row.fiat}
												</div>
												<div className={s.rowMeta}>
													{when(row.updatedAt)} · {row.detail}
												</div>
											</div>
											<span
												className={`${s.pill} ${
													row.state === "settled"
														? s.pillLive
														: row.state === "failed"
															? s.pillWarn
															: ""
												}`}
											>
												{row.stage}
											</span>
										</li>
									))}
								</ul>
							)}

							{!offramp.webhook.configured ? (
								<p className={s.cardNote}>
									No webhook key is set, so a sale stays on its way here even
									after MoonPay pays out.
								</p>
							) : null}
						</section>
					) : null}

					<section className={s.card}>
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>Routes out</h2>
						</div>
						<ul className={s.list}>
							<li className={a.doorRow}>
								<span className={`${s.chip} ${s.chipAccent}`}>
									<Wallet size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>To a wallet</div>
									<div className={s.rowMeta}>
										Straight out to an address on Stellar.
									</div>
								</div>
								<Link to="/send-out" className="btn-link">
									Send out
								</Link>
							</li>
							<li className={a.doorRow}>
								<span className={s.chip}>
									<Banknote size={18} strokeWidth={1.75} aria-hidden="true" />
								</span>
								<div>
									<div className={s.rowLabel}>To a bank account</div>
									<div className={s.rowMeta}>
										Through MoonPay, above. They collect the bank details
										and run the payout.
									</div>
								</div>
								<span className={`${s.pill} ${s.pillWarn}`}>Sandbox</span>
							</li>
						</ul>
						<p className={s.cardNote}>
							Cashing out redeems from the fund first, so the money stops
							earning only when it actually leaves.
						</p>
					</section>
				</>
			)}
		</div>
	)
}
