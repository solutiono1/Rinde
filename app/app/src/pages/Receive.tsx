import { useState } from "react"
import { Link } from "react-router-dom"
import { QRCodeSVG } from "qrcode.react"
import { Check, Copy, Share2 } from "lucide-react"
import PageHead from "../components/app/PageHead"
import { useMockAccount } from "../providers/MockAccountProvider"
import s from "../styles/app-page.module.css"
import r from "./Receive.module.css"

/* UX.md section 2, step 5, first option: "Receive from a friend, show @handle
   and a QR to share". That is the whole page. No address, no chain, no memo
   field: on Rinde the handle is the address, and that is the point. */

export default function Receive() {
	const { handle, simulateFunding, balance } = useMockAccount()
	const [copied, setCopied] = useState<"handle" | "link" | null>(null)
	const at = `@${handle || "you"}`
	const link = `https://rinde.app/${at}`

	function copy(what: "handle" | "link") {
		const text = what === "handle" ? at : link
		navigator.clipboard?.writeText(text).then(
			() => {
				setCopied(what)
				window.setTimeout(() => setCopied(null), 1600)
			},
			() => setCopied(null),
		)
	}

	async function share() {
		if (navigator.share) {
			try {
				await navigator.share({ title: "Pay me on Rinde", text: at, url: link })
				return
			} catch {
				// Cancelled, or the browser refused. Fall through to the copy.
			}
		}
		copy("link")
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="at"
				title="Receive"
				sub="Share your handle. Anyone on Rinde can send to it, from any chain."
			/>

			<div className={s.cols}>
				<section className={`${s.card} ${r.handleCard}`}>
					<p className={r.handleLabel}>Your handle</p>
					<p className={r.handle}>{at}</p>
					<div className={r.actions}>
						<button
							type="button"
							className="btn-secondary"
							onClick={() => copy("handle")}
						>
							{copied === "handle" ? (
								<>
									<Check size={15} strokeWidth={2} aria-hidden="true" /> Copied
								</>
							) : (
								<>
									<Copy size={15} strokeWidth={2} aria-hidden="true" /> Copy handle
								</>
							)}
						</button>
						<button type="button" className="btn-primary" onClick={share}>
							<Share2 size={15} strokeWidth={2} aria-hidden="true" /> Share link
						</button>
					</div>
					<p className={s.cardNote}>
						Money sent to {at} lands on Stellar whichever chain it left from.
						Nothing to bridge and nothing to swap.
					</p>
				</section>

				<section className={`${s.card} ${s.cardTint} ${r.qrCard}`}>
					<div className={s.cardHead}>
						<h2 className={s.cardTitle}>Scan to pay you</h2>
					</div>
					<span className={r.qrPad}>
						<QRCodeSVG
							value={link}
							size={176}
							level="M"
							marginSize={2}
							bgColor="#ffffff"
							fgColor="#101510"
							title={`Rinde handle ${at}`}
						/>
					</span>
					<p className={s.hint}>{link}</p>
				</section>
			</div>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Coming from another chain?</h2>
				</div>
				<p className={s.cardNote}>
					A handle only works for someone who is already on Rinde. For an
					exchange, a card or a wallet elsewhere, use a deposit address.
				</p>
				<div className={s.actions}>
					<Link to="/arrive" className="btn-secondary">
						Add money
					</Link>
					{balance === 0 ? (
						<button
							type="button"
							className="btn-link"
							onClick={simulateFunding}
						>
							Simulate an incoming payment
							<span className="testnet-tag">Testnet</span>
						</button>
					) : null}
				</div>
			</section>
		</div>
	)
}
