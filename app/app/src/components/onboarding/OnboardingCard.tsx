import type { ReactNode } from "react"
import styles from "./OnboardingCard.module.css"

const STEPS = ["Sign up", "Handle", "PIN / biometric", "Ready"]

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
		<div className={`rinde-card ${styles.card}`}>
			<div className={styles.progress}>
				{STEPS.map((label, i) => (
					<div key={label} className={styles.progressStep}>
						<span
							className={`${styles.dot} ${i <= stepIndex ? styles.dotDone : ""}`}
						/>
						<span className={styles.progressLabel}>{label}</span>
					</div>
				))}
			</div>
			<h1 className={styles.title}>{title}</h1>
			{subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
			<div className={styles.content}>{children}</div>
		</div>
	)
}
