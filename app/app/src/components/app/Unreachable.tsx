import { CloudOff } from "lucide-react"
import Empty from "./Empty"

/**
 * What a screen shows when it could not read the truth.
 *
 * Never a zero and never a stand-in number. It says it could not read and
 * offers to try again.
 */
export default function Unreachable({
	line = "Rinde cannot be reached right now.",
	onRetry,
}: {
	line?: string
	onRetry: () => void
}) {
	return (
		<div role="alert">
			<Empty icon={CloudOff} line={line}>
				<button type="button" className="btn-secondary" onClick={onRetry}>
					Try again
				</button>
			</Empty>
		</div>
	)
}
