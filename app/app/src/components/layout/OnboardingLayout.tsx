import { Link, Outlet } from "react-router-dom"
import styles from "./OnboardingLayout.module.css"

export default function OnboardingLayout() {
	return (
		<div className={styles.layout}>
			<header className={styles.header}>
				<Link to="/" className={styles.logo}>
					Rinde
				</Link>
			</header>
			<main className={styles.main}>
				<Outlet />
			</main>
		</div>
	)
}
