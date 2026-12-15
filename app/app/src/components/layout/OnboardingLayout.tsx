import { Link, Outlet, useLocation } from "react-router-dom"
import styles from "./OnboardingLayout.module.css"
import OfflineNote from "../ui/OfflineNote"

/* Barister's sign in layout: a full bleed photograph on the left carrying the
   wordmark and the promise, the form alone on the right. The flow and the step
   order behind it are unchanged. */

export default function OnboardingLayout() {
	const { pathname } = useLocation()
	/* The other door. It sits under the legal line because that is where the
	   reference puts it, and because it is the last thing you read before you
	   decide you are on the wrong screen. */
	const other =
		pathname === "/login"
			? { lead: "New here?", label: "Create an account", to: "/signup" }
			: pathname === "/signup"
				? { lead: "Already have an account?", label: "Log in", to: "/login" }
				: null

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
				<OfflineNote className={styles.offline} />
				<p className={styles.legal}>
					By continuing you agree to our <Link to="/terms">Terms</Link> and{" "}
					<Link to="/privacy">Privacy Policy</Link>.
				</p>
				{other ? (
					<p className={styles.other}>
						{other.lead} <Link to={other.to}>{other.label}</Link>
					</p>
				) : null}
			</main>
		</div>
	)
}
