import { useEffect, useRef } from "react"

/**
 * A confetti burst, drawn with the Web Animations API.
 *
 * No library. Twenty six pieces, each a small rounded rectangle thrown from
 * one point with its own angle, distance, spin and fall, so no two runs look
 * alike. The colours are the Rinde ramp plus the cream and the signal, which
 * is what keeps it from looking like a generic party and keeps it on brand.
 *
 * It runs once, cleans up after itself, and does nothing at all when the
 * viewer has asked for reduced motion, where a burst is exactly the kind of
 * thing that setting is for.
 */

const COLOURS = [
	"#0a6b3d",
	"#12b268",
	"#4bae7f",
	"#8bcbaa",
	"#d6eee1",
	"#c2410c",
	"#fdf6ec",
]

const PIECES = 26

export default function Confetti({ run }: { run: boolean }) {
	const layer = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!run) return
		const host = layer.current
		if (!host) return
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
		/* No "already fired" guard here. React runs an effect, tears it down and
		   runs it again on every mount in development, and a guard would let the
		   teardown win: the pieces would be made, removed, and never remade. */

		const animations: Animation[] = []
		for (let i = 0; i < PIECES; i++) {
			const piece = document.createElement("i")
			const wide = Math.random() > 0.5
			Object.assign(piece.style, {
				position: "absolute",
				left: "50%",
				top: "0",
				width: wide ? "9px" : "5px",
				height: wide ? "5px" : "11px",
				borderRadius: "1.5px",
				background: COLOURS[i % COLOURS.length],
				willChange: "transform, opacity",
			})
			host.appendChild(piece)

			// Fan out across the upper half, then let gravity take over.
			const angle = (-150 + Math.random() * 120) * (Math.PI / 180)
			const reach = 90 + Math.random() * 190
			const x = Math.cos(angle) * reach
			const lift = Math.sin(angle) * reach
			const drop = 260 + Math.random() * 200
			const spin = (Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 540)

			animations.push(
				piece.animate(
					[
						{ transform: "translate3d(0,0,0) rotate(0deg)", opacity: 1 },
						{
							transform: `translate3d(${x * 0.7}px, ${lift}px, 0) rotate(${spin * 0.45}deg)`,
							opacity: 1,
							offset: 0.35,
						},
						{
							transform: `translate3d(${x}px, ${lift + drop}px, 0) rotate(${spin}deg)`,
							opacity: 0,
						},
					],
					{
						duration: 1500 + Math.random() * 900,
						delay: Math.random() * 180,
						easing: "cubic-bezier(.17,.67,.37,1)",
						fill: "forwards",
					},
				),
			)
		}

		return () => {
			animations.forEach((a) => a.cancel())
			host.replaceChildren()
		}
	}, [run])

	return (
		<div
			ref={layer}
			aria-hidden="true"
			style={{
				position: "absolute",
				inset: "0 0 auto 0",
				height: 0,
				pointerEvents: "none",
				zIndex: 2,
			}}
		/>
	)
}
