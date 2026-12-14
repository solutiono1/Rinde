import { useCallback, useEffect, useRef, useState } from "react"
import styles from "./PhotoRail.module.css"

/* Haawi's photo cards, measured on the live site: 3:4 on small screens and
   again at desktop, 568 by 757 rendered, object-cover, a 12px radius and the
   caption sitting over the bottom left corner. Two sit side by side.

   Ours runs the same card as a slideshow. Every number below is derived, not
   guessed: the card is (100% - gap) / 2 of the track at desktop and 100% of it
   below 900px, so one translate of (card + gap) per step always lands a card
   exactly on the left edge. The last page stops at COUNT - visible so the
   track never scrolls past its own end. */

type Shot = { src: string; caption: string; alt: string }

const SHOTS: Shot[] = [
	{
		src: "/img/photo/photo-1.webp",
		caption: "Cash in, anywhere",
		alt: "A street vendor pushing a food cart under bright umbrellas",
	},
	{
		src: "/img/photo/photo-2.webp",
		caption: "Her shop, her terms",
		alt: "A shop owner standing among racks of clothes",
	},
	{
		src: "/img/photo/photo-3.webp",
		caption: "Paid before the cup lands",
		alt: "A barista holding a portafilter behind the counter",
	},
	{
		src: "/img/photo/photo-4.webp",
		caption: "One tap to pay",
		alt: "A phone held against a contactless payment terminal",
	},
	{
		src: "/img/photo/photo-5.webp",
		caption: "Phone to phone",
		alt: "Two people paying each other with phones across a counter",
	},
	{
		src: "/img/photo/photo-6.webp",
		caption: "Market day",
		alt: "A market trader behind crates of tomatoes",
	},
	{
		src: "/img/photo/photo-7.webp",
		caption: "Every stall is a business",
		alt: "A market street with traders and a passing motorbike",
	},
	{
		src: "/img/photo/photo-8.webp",
		caption: "Money moves with people",
		alt: "A crowded market street seen down its length",
	},
]

const AUTOPLAY_MS = 5200

export default function PhotoRail() {
	const [index, setIndex] = useState(0)
	const [visible, setVisible] = useState(2)
	const [paused, setPaused] = useState(false)
	const rail = useRef<HTMLDivElement>(null)

	/* One breakpoint, matched to the CSS below. Two cards, then one. */
	useEffect(() => {
		const mq = window.matchMedia("(max-width: 899px)")
		const read = () => setVisible(mq.matches ? 1 : 2)
		read()
		mq.addEventListener("change", read)
		return () => mq.removeEventListener("change", read)
	}, [])

	const last = Math.max(0, SHOTS.length - visible)
	useEffect(() => setIndex((i) => Math.min(i, last)), [last])

	const go = useCallback(
		(next: number) => setIndex(((next % (last + 1)) + last + 1) % (last + 1)),
		[last],
	)

	/* Autoplay, but not for anyone who asked the system to stop motion, and not
	   while the rail is hovered, focused or off screen. */
	useEffect(() => {
		if (paused) return
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
		const t = window.setInterval(() => setIndex((i) => (i >= last ? 0 : i + 1)), AUTOPLAY_MS)
		return () => window.clearInterval(t)
	}, [paused, last])

	useEffect(() => {
		const el = rail.current
		if (!el || typeof IntersectionObserver === "undefined") return
		const io = new IntersectionObserver(([e]) => setPaused((p) => (e.isIntersecting ? p : true)), {
			threshold: 0.2,
		})
		io.observe(el)
		return () => io.disconnect()
	}, [])

	const onKey = (e: React.KeyboardEvent) => {
		if (e.key === "ArrowRight") {
			e.preventDefault()
			go(index + 1)
		}
		if (e.key === "ArrowLeft") {
			e.preventDefault()
			go(index - 1)
		}
	}

	return (
		<section className={styles.section} aria-labelledby="photo-rail-heading">
			<div className={styles.head}>
				<div>
					<h2 id="photo-rail-heading" className={`display-lg ${styles.heading}`}>
						Money moves between people
					</h2>
					<p className={styles.sub}>A balance is only useful where you spend it.</p>
				</div>

				<div className={styles.controls}>
					<button
						type="button"
						className={styles.arrow}
						onClick={() => go(index - 1)}
						disabled={index === 0}
						aria-label="Previous photographs"
					>
						<Chevron dir="left" />
					</button>
					<span className={styles.count} aria-hidden="true">
						{index + 1} / {last + 1}
					</span>
					<button
						type="button"
						className={styles.arrow}
						onClick={() => go(index + 1)}
						disabled={index === last}
						aria-label="Next photographs"
					>
						<Chevron dir="right" />
					</button>
				</div>
			</div>

			<div
				ref={rail}
				className={styles.rail}
				role="group"
				aria-roledescription="carousel"
				aria-label="Photographs"
				tabIndex={0}
				onKeyDown={onKey}
				onMouseEnter={() => setPaused(true)}
				onMouseLeave={() => setPaused(false)}
				onFocus={() => setPaused(true)}
				onBlur={() => setPaused(false)}
			>
				<div
					className={styles.track}
					style={{ transform: `translate3d(calc(${index} * (-1 * (var(--card) + var(--gap)))), 0, 0)` }}
				>
					{SHOTS.map((s, i) => (
						<figure
							key={s.src}
							className={styles.card}
							aria-hidden={i < index || i >= index + visible}
						>
							<img
								src={s.src}
								alt={s.alt}
								width={1136}
								height={1514}
								loading={i < 2 ? "eager" : "lazy"}
								decoding="async"
							/>
							<figcaption className={styles.caption}>{s.caption}</figcaption>
						</figure>
					))}
				</div>
			</div>

			<div className={styles.dots}>
				{Array.from({ length: last + 1 }, (_, i) => (
					<button
						key={i}
						type="button"
						className={`${styles.dot} ${i === index ? styles.dotOn : ""}`}
						onClick={() => go(i)}
						aria-label={`Go to photograph ${i + 1}`}
						aria-current={i === index}
					/>
				))}
			</div>
		</section>
	)
}

function Chevron({ dir }: { dir: "left" | "right" }) {
	return (
		<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
			<path
				d={dir === "left" ? "M10 3L5 8l5 5" : "M6 3l5 5-5 5"}
				stroke="currentColor"
				strokeWidth="1.7"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	)
}
