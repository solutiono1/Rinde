import { Link, Navigate } from "react-router-dom"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./FundAccount.module.css"

/* UX.md section 2, step 5. Three options, and the third is deliberately not
   one of the other two: skipping is normal, so it reads as a line of text
   rather than a third thing to weigh up.

   Both buttons go somewhere real. Receive is the handle and its QR code; Add
   money is the Arrive flow with the deposit addresses. Neither invents a
   balance on the way. */

export default function FundAccount() {
	const { step, handle } = useMockAccount()

	if (step !== "accountReady") {
		return <Navigate to="/signup" replace />
	}

	return (
		<div className={styles.wrap}>
			<h1 className={styles.title}>Fund your account</h1>
			<p className={styles.subtitle}>Optional. Have a look around first if you like.</p>

			<div className={styles.options}>
				<div className={styles.option}>
					<Link to="/receive" className="btn-primary">
						Receive from a friend
					</Link>
					<p className={styles.hint}>Share @{handle || "you"}.</p>
				</div>
				<div className={styles.option}>
					<Link to="/arrive" className="btn-secondary">
						Add money
					</Link>
					<p className={styles.hint}>From Solana, Ethereum and more.</p>
				</div>
			</div>

			<p className={styles.skip}>
				<Link to="/home">Skip for now</Link>
			</p>
		</div>
	)
}
