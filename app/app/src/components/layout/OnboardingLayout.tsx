import { Link, Outlet } from "react-router-dom"
import styles from "./OnboardingLayout.module.css"

/* Barister's sign in layout: a full bleed photograph on the left carrying the
   wordmark and the promise, the form alone on the right. The flow and the step
   order behind it are unchanged. */

export default function OnboardingLayout() {
	return (
		<div className={styles.layout}>
			<aside className={styles.aside}>
				<img
					className={styles.photo}
					src="/img/auth-portrait.jpg"
					alt=""
					aria-hidden="true"
				/>
				<div className={styles.scrim} />
				<Link to="/" className={styles.logo}>
					Rinde
				</Link>
				<div className={styles.pitch}>
					<h2 className={`display-md ${styles.pitchTitle}`}>
						Any chain in,
						<br />
						one balance out.
					</h2>
					<p className={styles.pitchBody}>
						No seed phrase, no bridge to work out, no cashing out before you
						can spend.
					</p>
				</div>
			</aside>

			<main className={styles.panel}>
				<Link to="/" className={styles.logoMobile}>
					Rinde
				</Link>
				<div className={styles.panelInner}>
					<Outlet />
				</div>
				<p className={styles.legal}>
					Testnet build. No real money moves here. By continuing you agree to the{" "}
					<Link to="/terms">terms</Link> and the{" "}
					<Link to="/privacy">privacy notice</Link>.
				</p>
			</main>
		</div>
	)
}
