import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { QRCodeSVG } from "qrcode.react"
import {
	Banknote,
	Building2,
	Check,
	Copy,
	Link2,
	QrCode,
	Wallet,
} from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import { usd } from "../lib/money"
import s from "../styles/app-page.module.css"
import a from "./Arrive.module.css"

/* UX.md §8, both directions. In on the left tab, out on the right, the way
   Talise splits a ramps page. Every door says plainly how far it is built. */

const TRACK = [
	{ key: "detected", label: "Detected on the source chain" },
	{ key: "converting", label: "Converting to a stable asset" },
	{ key: "bridging", label: "Bridging to Stellar" },
	{ key: "credited", label: "Credited to your balance" },
] as const

type Side = "in" | "out"

export default function Arrive() {
	const { chains, balance, cashOut } = useMockAccount()
	const live = chains.filter((c) => c.status === "live")

	const [side, setSide] = useState<Side>(() =>
		window.location.hash === "#cash-out" ? "out" : "in",
	)
	const [picked, setPicked] = useState(live[0]?.name ?? "Stellar")
	const [copied, setCopied] = useState(false)
	const [showQr, setShowQr] = useState(false)
	const [stage, setStage] = useState(-1)

	const [outAmount, setOutAmount] = useState("")
	const [outTo, setOutTo] = useState("")
	const [outError, setOutError] = useState("")
	const [outRef, setOutRef] = useState("")

	const chain = chains.find((c) => c.name === picked)

	useEffect(() => {
		if (stage < 0 || stage >= TRACK.length - 1) return
		const t = window.setTimeout(() => setStage((n) => n + 1), 1400)
		return () => window.clearTimeout(t)
	}, [stage])

	function copy() {
		if (!chain?.address) return
		navigator.clipboard?.writeText(chain.address).then(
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
				sub="Bring money in from a chain, a bank or a card. Take it back out the same way."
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
										Send to the address below. It converts and bridges on the
										way in.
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
										Runs through MoonPay. Wired to their sandbox, so no real
										money moves yet.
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
										Pull funds straight out of a wallet you already hold.
									</div>
								</div>
								<span className={s.pill}>Not yet</span>
							</li>
						</ul>
					</section>

					{/* ------------------------------------------------ chains */}
					<section className={s.card}>
						<div className={s.cardHead}>
							<h2 className={s.cardTitle}>Where it is coming from</h2>
						</div>
						<ul className={s.list}>
							{chains.map((c) => (
								<li key={c.name} className={s.listRow}>
									<div>
										<div className={s.rowLabel}>{c.name}</div>
										<div className={s.rowMeta}>{c.note}</div>
									</div>
									<div className={s.rowRight}>
										{c.status === "live" ? (
											<button
												type="button"
												className={picked === c.name ? "btn-secondary" : "btn-link"}
												onClick={() => setPicked(c.name)}
											>
												{picked === c.name ? "Selected" : "Use this chain"}
											</button>
										) : (
											<span className={s.pill}>Not yet</span>
										)}
									</div>
								</li>
							))}
						</ul>
					</section>

					{/* ----------------------------------------------- address */}
					{chain?.address ? (
						<section className={`${s.card} ${s.cardTint}`}>
							<div className={s.cardHead}>
								<h2 className={s.cardTitle}>Your {chain.name} address</h2>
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

							<p className={s.mono}>{chain.address}</p>

							{showQr ? (
								<div className={a.qr}>
									<span className={a.qrPad}>
									<QRCodeSVG
										value={chain.address}
										size={168}
										level="M"
										marginSize={2}
										bgColor="#ffffff"
										fgColor="#101510"
										title={`${chain.name} address for Rinde`}
									/>
									</span>
									<p className={s.hint}>
										Scan it from the wallet you are sending from.
									</p>
								</div>
							) : null}

							<p className={s.cardNote}>
								Only send supported assets on {chain.name} to this address.
								Anything else can be lost, and no one can get it back for you.
							</p>
							<div className={s.actions}>
								<button
									type="button"
									className="btn-primary"
									onClick={() => setStage(0)}
								>
									Simulate an arrival
								</button>
							</div>
						</section>
					) : null}

					{/* ----------------------------------------------- tracker */}
					{stage >= 0 ? (
						<section className={s.card}>
							<div className={s.cardHead}>
								<h2 className={s.cardTitle}>Arrival</h2>
								<span
									className={`${s.pill} ${stage >= TRACK.length - 1 ? s.pillLive : ""}`}
								>
									{stage >= TRACK.length - 1 ? "Done" : "In progress"}
								</span>
							</div>
							<ul className={s.list}>
								{TRACK.map((t, i) => (
									<li key={t.key} className={s.listRow}>
										<span className={i <= stage ? s.rowLabel : s.rowMeta}>
											{t.label}
										</span>
										<span className={`${s.pill} ${i <= stage ? s.pillLive : ""}`}>
											{i < stage ? "Done" : i === stage ? "Now" : "Waiting"}
										</span>
									</li>
								))}
							</ul>
							<p className={s.cardNote}>
								These are the real states the router moves through. This build
								runs them on a timer because no money is moving on testnet here.
							</p>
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
