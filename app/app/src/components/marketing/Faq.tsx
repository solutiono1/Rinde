import { useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Plus } from "lucide-react"
import styles from "./Faq.module.css"

/* The stacked, darkening accordion. Each row is one step down a ramp from
   pale mint to the near black band colour, and the label colour is picked by
   measured contrast rather than by eye. */

/* Hand placed stops so the ramp keeps its chroma through the middle. A plain
   two point blend between a pale mint and a near black goes grey halfway
   down, which reads as a fault rather than a gradient. */

/** One colour, as three channels. A triple rather than a list, so nothing
    downstream has to wonder whether the blue is there. */
type Rgb = [number, number, number]

/** A stop on the ramp: where it sits, and what colour it is there. */
type Stop = [number, Rgb]

const RAMP: [Stop, ...Stop[]] = [
	[0.0, [0xef, 0xf8, 0xf1]],
	[0.22, [0xcd, 0xeb, 0xdb]],
	[0.45, [0x86, 0xcf, 0xac]],
	[0.65, [0x2e, 0x9a, 0x65]],
	[0.82, [0x0e, 0x6b, 0x41]],
	[1.0, [0x08, 0x1b, 0x12]],
]

function channel(c: number) {
	const s = c / 255
	return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: Rgb) {
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a: Rgb, b: Rgb) {
	const one = luminance(a)
	const two = luminance(b)
	return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
}

function hex([r, g, b]: Rgb) {
	return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`
}

function sample(t: number): Rgb {
	for (let i = 1; i < RAMP.length; i++) {
		const here = RAMP[i]
		const before = RAMP[i - 1]
		if (!here || !before) break
		const [t1, c1] = here
		if (t <= t1 || i === RAMP.length - 1) {
			const [t0, c0] = before
			const k = t1 === t0 ? 0 : (t - t0) / (t1 - t0)
			return [
				c0[0] + (c1[0] - c0[0]) * k,
				c0[1] + (c1[1] - c0[1]) * k,
				c0[2] + (c1[2] - c0[2]) * k,
			]
		}
	}
	return RAMP[0][1]
}

const INK: Rgb = [0x10, 0x15, 0x10]
const WHITE: Rgb = [0xff, 0xff, 0xff]

/** What WCAG AA asks of body text against its own background. */
const AA = 4.5

/**
 * Darkens a colour until white text on it clears AA.
 *
 * The middle of the ramp is the awkward part: a mid green is too dark for the
 * ink and too light for white, so measuring only one of them and taking the
 * other as the fallback ships a row at 4.44, which is a fail. Rather than
 * hand pick a new stop and hope, walk the colour towards the ramp's own dark
 * end until the measurement passes. Twenty steps is plenty and the change is
 * small enough that the gradient still reads as one ramp.
 */
function deepenForWhite(bg: Rgb): Rgb {
	const end = RAMP[RAMP.length - 1]?.[1] ?? [0, 0, 0]
	let here = bg
	for (let n = 0; n < 20 && contrast(here, WHITE) < AA; n++) {
		here = [
			here[0] + (end[0] - here[0]) * 0.12,
			here[1] + (end[1] - here[1]) * 0.12,
			here[2] + (end[2] - here[2]) * 0.12,
		]
	}
	return here
}

function step(i: number, total: number) {
	const sampled = sample(i / (total - 1))
	/* Whichever of the two the row can actually carry. Ink first, because
	   the pale end of the ramp is where most of the rows sit. */
	const onInk = contrast(sampled, INK)
	if (onInk >= AA) {
		return {
			background: hex(sampled),
			color: hex(INK),
			muted: "rgba(16,21,16,0.72)",
		}
	}
	const bg = deepenForWhite(sampled)
	return {
		background: hex(bg),
		color: hex(WHITE),
		muted: "rgba(255,255,255,0.78)",
	}
}

const ITEMS = [
	{
		q: "What is Rinde?",
		a: "A money app where your balance keeps earning until the second you spend it.",
	},
	{
		q: "Do I need a seed phrase?",
		a: "No. You sign in with Google or an email and a password, and a PIN guards anything that moves money.",
	},
	{
		q: "Is Rinde a bank?",
		a: "No. Rinde is not a bank, your balance is not a deposit, and it is not insured by any deposit scheme.",
	},
	{
		q: "Which chains can I bring money from?",
		a: "Stellar is home. Rinde also gives you a USDC address on Base, Ethereum, Polygon, Arbitrum and Avalanche testnets. Solana can be watched but not moved yet. The Add money screen says what each one does.",
	},
	{
		q: "Where does my balance actually sit?",
		a: "On Stellar. Part of it is cash and the rest is supplied to Blend, a lending pool on Stellar.",
	},
	{
		q: "What is BENJI?",
		a: "A tokenized money market fund run by Franklin Templeton, issued on Stellar. Its issuer has to authorize every holder, so it is not switched on yet. Today balances go to Blend, a lending pool.",
	},
	{
		q: "How much does it earn?",
		a: "Whatever the venue is paying at the time. The rate comes from the venue, it moves, and we show it live rather than promise a number. Testnet rates can be far higher than anything real, because the money is not.",
	},
	{
		q: "Do I have to cash out before I spend?",
		a: "No. Pay in USDC and Rinde borrows it against your balance, which stays put and keeps earning. You see the loan before you confirm. Pay in XLM and Rinde takes out what the payment and its fees need.",
	},
	{
		q: "Who holds my keys?",
		a: "Rinde does, so there is no phrase to lose. In this build the key is made on our server and stored encrypted there, which is a development arrangement and not custody as a regulated custodian would mean it. Splitting it so no single machine can sign alone is the work before mainnet.",
	},
	{
		q: "What happens if I lose my phone?",
		a: "You sign in again on a new device and set a new PIN. There is no phrase to recover because there is no phrase.",
	},
	{
		q: "Is this live with real money?",
		a: "No. This build runs on Stellar testnet with sandboxed rails, so nothing here moves real funds.",
	},
	{
		q: "What does a handle cost?",
		a: "Nothing. Your handle is how people send to you, in place of a long address.",
	},
	{
		q: "What are Leash and Pledge?",
		a: "Leash caps what an app or a person can pull from you. Pledge locks money against a goal until a witness says it was met or the deadline passes.",
	},
	{
		q: "Can I split a payment with friends?",
		a: "Yes. Split writes the tab down by handle, and each person pays their own share from their own balance, straight to whoever paid.",
	},
	{
		q: "What is Rinde working on next?",
		a: "Tokenized stocks as the balance you borrow against, card spending, and moving off testnet once custody has been reviewed.",
	},
]

export default function Faq() {
	const [open, setOpen] = useState<number | null>(null)

	return (
		<section id="faq" className={styles.faq}>
			<h2 className={`display-lg ${styles.heading}`}>Frequently asked questions</h2>
			<p className={styles.sub}>Everything you need to know about using Rinde.</p>

			<ul className={styles.list}>
				{ITEMS.map((item, i) => {
					const tone = step(i, ITEMS.length)
					const isOpen = open === i
					return (
						<li
							key={item.q}
							className={styles.row}
							style={{ background: tone.background, color: tone.color }}
						>
							<h3 className={styles.rowHeading}>
								<button
									type="button"
									className={styles.trigger}
									aria-expanded={isOpen}
									onClick={() => setOpen(isOpen ? null : i)}
								>
									<span>{item.q}</span>
									<Plus
										className={`${styles.sign} ${isOpen ? styles.signOpen : ""}`}
										size={20}
										strokeWidth={1.75}
										aria-hidden="true"
									/>
								</button>
							</h3>
							<AnimatePresence initial={false}>
								{isOpen && (
									<motion.div
										className={styles.answerWrap}
										initial={{ height: 0, opacity: 0 }}
										animate={{ height: "auto", opacity: 1 }}
										exit={{ height: 0, opacity: 0 }}
										transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
									>
										<p className={styles.answer} style={{ color: tone.muted }}>
											{item.a}
										</p>
									</motion.div>
								)}
							</AnimatePresence>
						</li>
					)
				})}
			</ul>
		</section>
	)
}
