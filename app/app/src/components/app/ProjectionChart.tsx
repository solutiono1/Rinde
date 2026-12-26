import { useState } from "react"
import { amount } from "../../lib/money"

const xlm = (value: number) => amount(value, "XLM")
import s from "./ProjectionChart.module.css"

/**
 * What a balance could be worth later, at a rate that is published by the
 * fund and moves with short term interest rates.
 *
 * This is an estimate, not a record of anything that happened, so the figure
 * says so on its face: the heading carries an "Estimate" tag and the note
 * states the one assumption (the rate holds, nothing is added or spent).
 * Two series, so there is a legend, direct labels on the last bar, and the
 * same numbers in a table under the chart.
 */

const RANGES: [string, number][] = [
	["1y", 1],
	["3y", 3],
	["5y", 5],
	["10y", 10],
]

type Point = { label: string; principal: number; earnings: number }

function build(principal: number, rate: number, years: number): Point[] {
	const at = (t: number) => {
		const value = principal * Math.pow(1 + rate, t)
		return { principal, earnings: Math.max(0, value - principal) }
	}
	if (years === 1) {
		return [0.25, 0.5, 0.75, 1].map((t) => ({
			label: `${Math.round(t * 12)}m`,
			...at(t),
		}))
	}
	return Array.from({ length: years }, (_, i) => ({
		label: `${i + 1}y`,
		...at(i + 1),
	}))
}

export default function ProjectionChart({
	principal,
	rate,
}: {
	principal: number
	rate: number
}) {
	/**
	 * A rate nobody should be compounding for ten years.
	 *
	 * Blend's testnet XLM reserve runs nearly fully lent, so it can quote
	 * hundreds of percent a year. Compounding that over a decade produces a
	 * number with no relationship to anything, drawn as a confident curve.
	 * Above this the projection stops at a year and says why, because the
	 * honest thing to show is the arithmetic, not a forecast.
	 */
	const wild = rate > 0.25
	const [years, setYears] = useState(wild ? 1 : 5)
	const [hover, setHover] = useState<number | null>(null)
	const [table, setTable] = useState(false)

	const points = build(principal, rate, years)
	const last = points[points.length - 1]
	const top = last ? last.principal + last.earnings : 1

	return (
		<figure className={s.figure}>
			<figcaption className={s.head}>
				<span className={s.headText}>
					<span className={s.title}>What it could grow to</span>
					<span className={s.tag}>Estimate</span>
				</span>
				<span className={s.ranges} role="tablist" aria-label="Projection length">
					{(wild ? RANGES.slice(0, 1) : RANGES).map(([label, n]) => (
						<button
							key={label}
							type="button"
							role="tab"
							aria-selected={years === n}
							className={years === n ? s.rangeOn : s.range}
							onClick={() => setYears(n)}
						>
							{label}
						</button>
					))}
				</span>
			</figcaption>

			<div className={s.legend}>
				<span className={s.key}>
					<span className={`${s.swatch} ${s.swatchPrincipal}`} />
					What you put in
				</span>
				<span className={s.key}>
					<span className={`${s.swatch} ${s.swatchEarnings}`} />
					What it earns
				</span>
			</div>

			<div className={s.plot}>
				{points.map((p, i) => {
					const total = p.principal + p.earnings
					const isLast = i === points.length - 1
					return (
						<div
							key={p.label}
							className={s.col}
							onMouseEnter={() => setHover(i)}
							onMouseLeave={() => setHover(null)}
							onFocus={() => setHover(i)}
							onBlur={() => setHover(null)}
							tabIndex={0}
							aria-label={`${p.label}, ${xlm(total)} in total, ${xlm(p.earnings)} of it earned`}
						>
							{hover === i ? (
								<div className={s.tip} role="status">
									<strong>{xlm(total)}</strong>
									<span>
										{xlm(p.principal)} in, {xlm(p.earnings)} earned
									</span>
								</div>
							) : null}

							<div className={s.stack}>
								<div
									className={s.earnings}
									style={{ height: `${(p.earnings / top) * 100}%` }}
								/>
								<div
									className={s.principal}
									style={{ height: `${(p.principal / top) * 100}%` }}
								/>
							</div>

							<span className={isLast ? s.axisOn : s.axis}>{p.label}</span>
						</div>
					)
				})}
			</div>

			{last ? (
				<p className={s.note}>
					At {(rate * 100).toFixed(1)}% a year, {xlm(principal)} would be about{" "}
					<strong className={s.noteStrong}>
						{xlm(last.principal + last.earnings)}
					</strong>{" "}
					after {years === 1 ? "a year" : `${years} years`}, if the rate held
					and you added and spent nothing. Rates move, so the real number will
					differ.
				</p>
			) : null}

			{wild ? (
				<p className={s.note}>
					That rate is what the testnet pool is quoting right now, and a pool
					that is nearly fully lent quotes rates like it. It will not hold.
					Nothing longer than a year is shown, because compounding a number
					like that for a decade draws a confident curve out of nothing.
				</p>
			) : null}

			<button
				type="button"
				className="btn-link"
				onClick={() => setTable((v) => !v)}
				aria-expanded={table}
			>
				{table ? "Hide the numbers" : "See the numbers"}
			</button>

			{table ? (
				<table className={s.table}>
					<thead>
						<tr>
							<th scope="col">When</th>
							<th scope="col">In</th>
							<th scope="col">Earned</th>
							<th scope="col">Total</th>
						</tr>
					</thead>
					<tbody>
						{points.map((p) => (
							<tr key={p.label}>
								<th scope="row">{p.label}</th>
								<td className="numeric">{xlm(p.principal)}</td>
								<td className="numeric">{xlm(p.earnings)}</td>
								<td className="numeric">{xlm(p.principal + p.earnings)}</td>
							</tr>
						))}
					</tbody>
				</table>
			) : null}
		</figure>
	)
}
