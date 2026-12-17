import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import styles from "./CookieNotice.module.css"

/* The notice.
 *
 * Rinde sets one cookie, the signed in session, and nothing else: no
 * analytics, no advertising, no third party pixel. So this does not ask
 * permission for something it has already done. It says what is set, points
 * at the page that lists it, and remembers that it has been read.
 *
 * If anything beyond the session cookie is ever added, this is where the
 * choice goes, and it has to be a real choice: nothing non essential set
 * until somebody says yes. */

const KEY = "rinde.cookieNotice"

export default function CookieNotice() {
	const [show, setShow] = useState(false)

	useEffect(() => {
		try {
			setShow(window.localStorage.getItem(KEY) !== "read")
		} catch {
			/* Storage off, usually private mode. Showing it every visit is
			   the honest failure: better repeated than silently skipped. */
			setShow(true)
		}
	}, [])

	if (!show) return null

	return (
		<div className={styles.bar} role="region" aria-label="Cookies">
			<p className={styles.text}>
				Rinde sets one cookie, the one that keeps you signed in. No analytics
				and no advertising. <Link to="/cookies">What we set</Link>
			</p>
			<button
				type="button"
				className={styles.ok}
				onClick={() => {
					try {
						window.localStorage.setItem(KEY, "read")
					} catch {
						/* Nothing to remember it with. Close it for this visit. */
					}
					setShow(false)
				}}
			>
				Got it
			</button>
		</div>
	)
}
