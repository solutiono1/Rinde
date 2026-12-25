import { Link, Outlet, useLocation } from "react-router-dom"
import { useAccount } from "../../providers/AccountProvider"
import Unreachable from "../app/Unreachable"
import styles from "./OnboardingLayout.module.css"

/* Barister's sign in layout: a full bleed photograph on the left carrying the
   wordmark and the promise, the form alone on the right. The flow and the step
   order behind it are unchanged. */

export default function OnboardingLayout() {
	const { pathname } = useLocation()
	const { hydrated, unreachable, retry } = useAccount()
	/* Every step after the first belongs to somebody signed in. Until the
	   server has said who that is, showing the step would bounce them back to
	   the start. The two doors themselves can always be shown. */
	const waiting = !hydrated && pathname !== "/login" && pathname !== "/signup"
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
						Your money earns
						<br />
						until you spend it.
					</h2>
					<p className={styles.pitchBody}>
						No seed phrase to write down, and no cashing out before you can
						spend. On testnet for now.
					</p>
				</div>
			</aside>

			<main className={styles.panel}>
				<Link to="/" className={styles.logoMobile}>
					Rinde
				</Link>
				<div className={styles.panelInner}>
					{waiting ? (
						unreachable ? (
							<Unreachable onRetry={retry} />
						) : null
					) : (
						<Outlet />
					)}
				</div>
				{other ? (
					<p className={styles.other}>
						{other.lead} <Link to={other.to}>{other.label}</Link>
					</p>
				) : null}
			</main>
		</div>
	)
}
