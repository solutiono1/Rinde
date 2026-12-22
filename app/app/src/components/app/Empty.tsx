import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import s from "../../styles/app-page.module.css"

/**
 * The empty card, once.
 *
 * Pagor's, measured: a small grey disc, one short line under it, and the
 * action under that, centred in a card that already has its height. Every
 * empty state in the app goes through this, so none of them can drift into
 * its own arrangement and none of them can grow a paragraph.
 *
 * One line. If a sentence needs a second one, it belongs somewhere that is
 * not an empty state.
 */
export default function Empty({
	icon: Icon,
	line,
	children,
}: {
	icon: LucideIcon
	/** One short sentence. Not a paragraph. */
	line: string
	/** The action, if there is one worth offering here. */
	children?: ReactNode
}) {
	return (
		<div className={s.emptyState}>
			<span className={s.emptyIcon}>
				<Icon size={19} strokeWidth={1.75} aria-hidden="true" />
			</span>
			<p className={s.emptyLine}>{line}</p>
			{children}
		</div>
	)
}
