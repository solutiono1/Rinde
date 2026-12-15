import { useMockAccount } from "../../providers/MockAccountProvider"

/**
 * Says, out loud, that there is no server behind this screen.
 *
 * The app falls back to its own demo data when the API does not answer, so a
 * person can still walk the flow. What it must never do is let that look like
 * the real thing. This is the difference between a fallback and a lie.
 *
 * It renders nothing at all when the API is up.
 */
export default function OfflineNote({ className }: { className?: string }) {
	const { online, hydrated } = useMockAccount()
	if (!hydrated || online) return null
	return (
		<span className={`testnet-tag ${className ?? ""}`}>No server. Demo data.</span>
	)
}
