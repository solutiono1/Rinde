import { Link } from "react-router-dom"
import styles from "./Developers.module.css"

export default function Developers() {
	return (
		<div className={styles.page}>
			<span className="testnet-tag">Coming soon</span>
			<h1>Build with Rinde</h1>
			<p className={styles.sub}>
				REST API, an MCP server, and a TypeScript SDK for moving money
				through Rinde's rails are on the roadmap. Docs land once the core
				wallet flow is live on testnet.
			</p>
			<Link to="/" className="btn-link">
				Back to home
			</Link>
		</div>
	)
}
