import { useEffect, useState } from "react"
import { Check, Copy } from "lucide-react"
import { useMockAccount } from "../providers/MockAccountProvider"
import PageHead from "../components/app/PageHead"
import s from "../styles/app-page.module.css"

/* UX.md §8. Pick a source chain, show the address with a plain warning, and
   track the arrival through real states rather than a spinner. */

const TRACK = [
	{ key: "detected", label: "Detected on the source chain" },
	{ key: "converting", label: "Converting to a stable asset" },
	{ key: "bridging", label: "Bridging to Stellar" },
	{ key: "credited", label: "Credited to your balance" },
] as const

export default function Arrive() {
	const { chains } = useMockAccount()
	const live = chains.filter((c) => c.status === "live")
	const [picked, setPicked] = useState(live[0]?.name ?? "Stellar")
	const [copied, setCopied] = useState(false)
	const [stage, setStage] = useState(-1)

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

	return (
		<div className={s.page}>
			<PageHead
				icon="3d-coin"
				title="Add money"
				sub="Send from a chain you already use. It lands on Stellar as spendable balance."
			/>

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

			{chain?.address ? (
				<section className={`${s.card} ${s.cardTint}`}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Your {chain.name} address</h2>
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
					</div>
					<p className={s.mono}>{chain.address}</p>
					<p className={s.cardNote}>
						Only send supported assets on {chain.name} to this address. Anything
						else can be lost, and no one can get it back for you.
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
						These are the real states the router moves through. This build runs
						them on a timer because no money is moving on testnet here.
					</p>
				</section>
			) : null}

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Cash</h2>
					<span className={`${s.pill} ${s.pillWarn}`}>Sandbox</span>
				</div>
				<p className={s.empty}>
					Card and bank top up runs through MoonPay. The build is wired to their
					sandbox, so no real money moves and the button is off until it is.
				</p>
			</section>
		</div>
	)
}
