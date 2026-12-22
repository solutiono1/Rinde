import { useRef, useState } from "react"
import { Link } from "react-router-dom"
import { motion, useScroll, useTransform } from "motion/react"
import RevealWords, { settleTime } from "../components/motion/RevealWords"
import ProductShot, { type View } from "../components/marketing/ProductShot"
import Faq from "../components/marketing/Faq"
import PhotoRail from "../components/marketing/PhotoRail"
import Icon3D, { type Icon3DName } from "../components/ui/Icon3D"
import styles from "./Landing.module.css"

const HEADLINE = ["One balance,", "four chains"]

/** One tab of the how it works band. */
type Step = {
	id: View
	icon: Icon3DName
	tab: string
	/* A CSS module class. Vite types these through an index signature, so
	   under noUncheckedIndexedAccess they read as possibly missing. */
	tint: string | undefined
	title: string
	body: string
	link: string
	to: string
	/* The composed still for this step: the product on its backdrop. */
	shot: string
	alt: string
	/* Where the object sits in the copy card. The wallet and the pie are
	   solid shapes that covered words from the top corner, so those two sit
	   low; the @ and the card are open enough to stay high. */
	low?: true
}

/* Typed as a non empty tuple so the first step is a Step and not a maybe.
   The band has no meaning with nothing in it, and the type says so. */
const STEPS: [Step, ...Step[]] = [
	{
		id: "signup",
		icon: "at",
		tab: "Sign up",
		tint: styles.tintBlue,
		title: "No seed phrase to lose",
		body: "Google or an email and a password. Nothing to install, nothing to write down.",
		link: "Create your account",
		to: "/signup",
		shot: "/img/shot/shot-signup.webp",
		alt: "The Rinde home screen on a new account, balance at zero.",
	},
	{
		id: "arrive",
		icon: "wallet",
		tab: "Money arrives",
		tint: styles.tintGreen,
		title: "Bring value from four chains",
		body: "Stablecoins from Solana, Ethereum, Base and Polygon, and XLM on Stellar, into one account.",
		link: "Create your account",
		to: "/signup",
		low: true,
		shot: "/img/shot/shot-arrive.webp",
		alt: "The Rinde wallet screen, money arriving from Base, Solana, Ethereum and Polygon.",
	},
	{
		id: "earn",
		icon: "chart",
		tab: "It earns",
		tint: styles.tintCream,
		title: "It works while it sits",
		body: "Your balance goes to work in a lending pool or a money market fund. The rate comes from the venue and is shown live, never promised.",
		link: "How custody works",
		to: "#custody",
		low: true,
		shot: "/img/shot/shot-earn.webp",
		alt: "The Rinde earn screen, showing what the balance has earned.",
	},
	{
		id: "spend",
		icon: "card",
		tab: "Spend it",
		tint: styles.tintViolet,
		title: "Spend without cashing out",
		body: "Spending redeems exactly what you need at that moment. There is no separate cash out step.",
		link: "Create your account",
		to: "/signup",
		shot: "/img/shot/shot-spend.webp",
		alt: "The Rinde send screen, showing what a payment costs.",
	},
]


export default function Landing() {
	const heroRef = useRef<HTMLDivElement>(null)
	const [active, setActive] = useState<View>(STEPS[0].id)

	/* Haawi's move: the product shot is scroll linked, scaling up and rising
	   toward the viewport instead of sitting still. */
	const { scrollYProgress } = useScroll({
		target: heroRef,
		offset: ["start start", "end start"],
	})
	const shotScale = useTransform(scrollYProgress, [0, 1], [0.92, 1])
	const shotY = useTransform(scrollYProgress, [0, 1], [0, -56])

	const headlineWords = HEADLINE.join(" ").split(" ").length
	const afterHeadline = settleTime(headlineWords)
	const current = STEPS.find((s) => s.id === active) ?? STEPS[0]

	return (
		<div className={styles.page}>
			<section ref={heroRef} className={styles.hero}>
				<RevealWords lines={HEADLINE} className={`display-xxl ${styles.heroHeadline}`} />

				<motion.p
					className={styles.heroSub}
					initial={{ y: 12, opacity: 0 }}
					animate={{ y: 0, opacity: 1 }}
					transition={{ duration: 0.4, delay: afterHeadline - 0.1, ease: [0.2, 0, 0, 1] }}
				>
					Bring in stablecoins from Solana, Ethereum, Base or Polygon, and they
					land as one spendable balance that goes to work while it sits.
				</motion.p>

				<motion.div
					className={styles.heroShot}
					style={{ scale: shotScale, y: shotY }}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ duration: 0.5, delay: afterHeadline, ease: [0.2, 0, 0, 1] }}
				>
					<ProductShot />
				</motion.div>
			</section>

			<section id="how-it-works" className={styles.band}>
				<h2 className={`display-lg ${styles.bandHeading}`}>
					Money in, money working, money out
				</h2>
				<p className={styles.bandSub}>
					Four steps, one account.
				</p>

				<div className={styles.tabs} role="tablist" aria-label="How Rinde works">
					{STEPS.map((s) => (
						<button
							key={s.id}
							role="tab"
							aria-selected={active === s.id}
							className={`${styles.tab} ${active === s.id ? styles.tabActive : ""}`}
							onClick={() => setActive(s.id)}
						>
							{s.tab}
						</button>
					))}
				</div>

				<div className={styles.panel}>
					<motion.div
						key={current.id}
						className={`${styles.panelCopy} ${current.tint ?? ""}`}
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
					>
						{/* One object in the card's top right, clear of the words.
						    It was larger and hung off the corner, but the card clips
						    its overflow, so the object read as cut rather than as
						    bleeding. Sized to sit inside with air around it. */}
						<Icon3D
							name={current.icon}
							size={88}
							className={`${styles.panelIcon} ${current.low ? styles.panelIconLow : ""}`}
						/>
						<span className={`label ${styles.panelLabel}`}>{current.tab}</span>
						<h3 className={`display-md ${styles.panelTitle}`}>{current.title}</h3>
						<p className={styles.panelBody}>{current.body}</p>
						{current.to.startsWith("/") ? (
							<Link to={current.to} className="btn-link">
								{current.link}
							</Link>
						) : (
							<a href={current.to} className="btn-link">
								{current.link}
							</a>
						)}
					</motion.div>

					<motion.div
						key={`${current.id}-shot`}
						className={styles.panelShot}
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: 0.2, delay: 0.04, ease: [0.2, 0, 0, 1] }}
					>
						<img
							src={current.shot}
							alt={current.alt}
							width={1520}
							height={1080}
							loading="lazy"
							decoding="async"
							className={styles.panelImg}
						/>
					</motion.div>
				</div>
			</section>

			<PhotoRail />

			<section id="custody" className={styles.dark}>
				<div className={styles.darkInner}>
					<div className={styles.darkTop}>
						<h2 className={`display-lg ${styles.darkHeading}`}>
							Most wallets make you the vault.
							<span className={styles.darkAccent}>Rinde does not.</span>
						</h2>
						<Icon3D name="lock" size={148} className={styles.darkIcon} />
					</div>
					<div className={styles.darkGrid}>
						<p>
							Rinde holds the key, so there is no phrase to lose. In this build
							it is made on our server and encrypted there, and we say so rather
							than implying more.
						</p>
						<p>
							Signing in opens the app. Moving money asks for your PIN every
							time, and each confirmation is good for that one payment.
						</p>
						<p>
							This build runs on Stellar testnet with sandboxed rails. No real
							money moves here yet, and we say so.
						</p>
					</div>
				</div>
			</section>

			<Faq />

			<section className={styles.closing}>
				<h2 className={`display-md ${styles.closingHeading}`}>
					Put your money somewhere it works.
				</h2>
				<Link to="/signup" className="btn-primary">
					Create your account
				</Link>
			</section>
		</div>
	)
}
