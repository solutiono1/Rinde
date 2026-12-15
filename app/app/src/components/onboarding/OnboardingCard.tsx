import type { ReactNode } from "react"
import styles from "./OnboardingCard.module.css"

const STEPS = ["Sign up", "Handle", "PIN or biometric", "Ready"]

/**
 * The frame every onboarding step sits in.
 *
 * The four segment progress rule used to be drawn above the title. It is gone
 * from the page: it told the person nothing they could act on and it made the
 * first screen look like a form with homework attached. The steps themselves
 * are untouched, and the position is still announced to a screen reader, which
 * is the one audience that cannot see where it is in a flow.
 */
export default function OnboardingCard({
	stepIndex,
	title,
	subtitle,
	children,
}: {
	stepIndex: number
	title: string
	subtitle?: string
	children: ReactNode
}) {
	return (
		<div className={styles.card}>
			<p className={styles.srOnly}>
				Step {stepIndex + 1} of {STEPS.length}, {STEPS[stepIndex]}
			</p>
			<h1 className={styles.title}>{title}</h1>
			{subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
			<div className={styles.content}>{children}</div>
		</div>
	)
}
