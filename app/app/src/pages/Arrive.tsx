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
import { api, type ArrivalRow, type DoorsFromServer } from "../lib/api"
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
	const [outTo, setOutTo] = useState("")
	const [outError, setOutError] = useState("")
	const [outRef, setOutRef] = useState("")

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

	function submitCashOut(ev: React.FormEvent) {
		ev.preventDefault()
		const value = Number(outAmount)
		if (!outTo.trim()) {
			setOutError("Say where it should go.")
			return
		}
		if (!Number.isFinite(value) || value <= 0) {
			setOutError("Enter an amount above zero.")
			return
		}
		if (value > balance) {
			setOutError(`You have ${usd(balance)}.`)
			return
		}
		setOutError("")
		setOutRef(cashOut(value, outTo.trim()))
		setOutAmount("")
		setOutTo("")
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
									? `${door.asset} on ${chainName} only. It crosses to Stellar through ${doors?.corridor.name ?? "Circle"}.`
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
							<h2 className={s.cardTitle}>Send it out</h2>
							<span className="numeric">{usd(balance)} available</span>
						</div>

						<form className={s.form} onSubmit={submitCashOut}>
							<div className={s.field}>
								<label className={s.label} htmlFor="out-to">
									Where to
								</label>
								<input
									id="out-to"
									className="rinde-input"
									value={outTo}
									onChange={(ev) => setOutTo(ev.target.value)}
									placeholder="Bank account, or an address on a chain"
								/>
								<span className={s.hint}>
									A bank name here, or paste a wallet address. Check it twice:
									a payment out cannot be pulled back.
								</span>
							</div>
							<div className={s.field}>
								<label className={s.label} htmlFor="out-amount">
									Amount
								</label>
								<input
									id="out-amount"
									className="rinde-input"
									inputMode="decimal"
									value={outAmount}
									onChange={(ev) => setOutAmount(ev.target.value)}
									placeholder="0.00"
								/>
							</div>
							{outError ? <p className={s.error}>{outError}</p> : null}
							<div className={s.actions}>
								<button type="submit" className="btn-primary">
									Cash out
								</button>
							</div>
						</form>

						{outRef ? (
							<p className={s.cardNote}>
								Sent. Reference <span className={s.mono}>{outRef}</span>
							</p>
						) : null}
					</section>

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
										Also MoonPay, also sandbox. Payout partners differ by
										country, so the list comes later.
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
