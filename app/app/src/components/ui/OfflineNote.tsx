import { useMockAccount } from "../../providers/MockAccountProvider"
import s from "./OfflineNote.module.css"

/**
 * Says, out loud, that there is no server behind this screen.
 *
 * The app falls back to its own demo data when the API does not answer, so a
 * person can still walk the flow. What it must never do is let that look like
 * the real thing. This is the difference between a fallback and a lie.
 *
 * It used to shout it in an orange badge, which read as debug chrome on a
 * product that is not a debug tool. It is a quiet line now. The claim is the
 * part that matters, not the colour.
 *
 * It renders nothing at all when the API is up.
 */
export default function OfflineNote({ className }: { className?: string }) {
	const { online, hydrated } = useMockAccount()
	if (!hydrated || online) return null
	return <span className={`${s.note} ${className ?? ""}`}>Demo data</span>
}
