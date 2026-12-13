import { Navigate, useNavigate } from "react-router-dom"
import { useMockAccount } from "../../providers/MockAccountProvider"
import styles from "./FundAccount.module.css"

export default function FundAccount() {
	const navigate = useNavigate()
	const { step, handle, simulateFunding } = useMockAccount()

	if (step !== "accountReady") {
		return <Navigate to="/signup" replace />
	}

	function receiveFromFriend() {
		// Demo-only: simulates an inbound Send landing, so Home has something
		// to show. Real version just surfaces @handle + a QR code to share.
		simulateFunding()
		navigate("/home")
	}

	function addMoney() {
		simulateFunding()
		navigate("/home")
	}

	return (
		<div className={styles.wrap}>
			<h1 className={styles.title}>Fund your account</h1>
			<p className={styles.subtitle}>
				Optional — skip for now if you just want to look around.
			</p>
			<div className={styles.options}>
				<button
					type="button"
					className={`rinde-card ${styles.option}`}
					onClick={receiveFromFriend}
				>
					<h3>Receive from a friend</h3>
					<p>Share @{handle} — anyone on Rinde can send you money instantly.</p>
				</button>
				<button
					type="button"
					className={`rinde-card ${styles.option}`}
					onClick={addMoney}
				>
					<h3>
						Add money <span className="testnet-tag">Testnet</span>
					</h3>
					<p>
						Bring in crypto or tokenized stocks from Solana, Ethereum,
						Robinhood Chain, and more — arrives on Stellar automatically.
					</p>
				</button>
				<button
					type="button"
					className={`rinde-card ${styles.option}`}
					onClick={() => navigate("/home")}
				>
					<h3>Skip for now</h3>
					<p>Go straight to your Home screen — you can fund anytime.</p>
				</button>
			</div>
		</div>
	)
}
