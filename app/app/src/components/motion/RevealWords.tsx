import { motion } from "motion/react"

/* Word by word headline reveal.
   Values measured frame by frame from the Barister recording at 30fps:
   each word rises ~20px and fades in over ~400ms, staggered ~120ms,
   decelerating into place. See internal/DESIGN_SYSTEM.md section 2. */

const DURATION = 0.4
const STAGGER = 0.12
const RISE = 20
const EASE = [0.2, 0, 0, 1] as const

/** Seconds until a headline of this many words has fully settled.
    The nav uses this so chrome arrives after content, never before. */
export function settleTime(wordCount: number, delay = 0) {
	return delay + (wordCount - 1) * STAGGER + DURATION
}

type Props = {
	/** Each entry renders as its own line. */
	lines: string[]
	className?: string
	delay?: number
	as?: "h1" | "h2" | "p"
}

export default function RevealWords({
	lines,
	className,
	delay = 0,
	as: Tag = "h1",
}: Props) {
	let index = 0

	return (
		<Tag className={className}>
			{lines.map((line, lineNo) => (
				<span key={lineNo} style={{ display: "block" }}>
					{line.split(" ").map((word) => {
						const i = index++
						return (
							<span
								key={`${lineNo}-${i}`}
								style={{
									display: "inline-block",
									overflow: "hidden",
									verticalAlign: "top",
								}}
							>
								<motion.span
									style={{ display: "inline-block", willChange: "transform, opacity" }}
									initial={{ y: RISE, opacity: 0 }}
									animate={{ y: 0, opacity: 1 }}
									transition={{
										duration: DURATION,
										delay: delay + i * STAGGER,
										ease: EASE,
									}}
								>
									{word}
								</motion.span>
								{" "}
							</span>
						)
					})}
				</span>
			))}
		</Tag>
	)
}
