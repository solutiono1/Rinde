import { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Bell, Search } from "lucide-react"
import { useAccount } from "../../providers/AccountProvider"
import { describe, when } from "../../lib/activity"
import { greet } from "../../lib/greeting"
import { MASK, amount } from "../../lib/money"
import CommandPalette from "./CommandPalette"
import s from "./TopBar.module.css"

/* The signed in header. Greeting on the left, jump to in the middle, bell
   and avatar on the right, the way Comparta holds it. */

const SEEN = "rinde.seen"

/** When the bell was last opened here. Only a time, and only in this browser. */
function lastSeen() {
	try {
		return Number(window.localStorage.getItem(SEEN) ?? 0)
	} catch {
		return 0
	}
}

export default function TopBar() {
	const { name, handle, activity, hideAmounts } = useAccount()
	const [seen, setSeen] = useState(lastSeen)
	/* Money that came in from somebody else. The ledger is the feed, so there
	   is nothing here that did not happen. */
	const arrivals = (activity ?? [])
		.filter((row) => row.direction === "in" && row.kind !== "fund" && row.kind !== "loan")
		.slice(0, 8)
	const unread = arrivals.filter((row) => Date.parse(row.at) > seen).length

	function openBell() {
		setBellOpen((open) => !open)
		const now = Date.now()
		setSeen(now)
		try {
			window.localStorage.setItem(SEEN, String(now))
		} catch {
			/* No storage. The dot comes back on reload, which is harmless. */
		}
	}

	const navigate = useNavigate()
	const [paletteOpen, setPaletteOpen] = useState(false)
	const [bellOpen, setBellOpen] = useState(false)
	const bell = useRef<HTMLDivElement>(null)

	/* The greeting is the viewer's own time of day, and it has to keep up: a
	   session left open across 17:00 should stop saying good afternoon. */
	const [now, setNow] = useState(() => new Date())
	useEffect(() => {
		const id = window.setInterval(() => setNow(new Date()), 60_000)
		return () => window.clearInterval(id)
	}, [])

	useEffect(() => {
		function onKey(e: KeyboardEvent) {
			if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault()
				setBellOpen(false)
				setPaletteOpen((v) => !v)
			}
			if (e.key === "/" && !paletteOpen) {
				const el = document.activeElement
				const typing =
					el instanceof HTMLInputElement ||
					el instanceof HTMLTextAreaElement ||
					(el instanceof HTMLElement && el.isContentEditable)
				if (!typing) {
					e.preventDefault()
					setPaletteOpen(true)
				}
			}
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [paletteOpen])

	useEffect(() => {
		if (!bellOpen) return
		function onDown(e: MouseEvent) {
			if (bell.current && !bell.current.contains(e.target as Node)) {
				setBellOpen(false)
			}
		}
		function onKey(e: KeyboardEvent) {
			if (e.key === "Escape") setBellOpen(false)
		}
		window.addEventListener("mousedown", onDown)
		window.addEventListener("keydown", onKey)
		return () => {
			window.removeEventListener("mousedown", onDown)
			window.removeEventListener("keydown", onKey)
		}
	}, [bellOpen])

	return (
		<>
			{/* The palette dims and blurs the page behind it. The bell now does the
			    same, so the two overlays read as one behaviour rather than two. */}
			{bellOpen ? <div className={s.scrim} aria-hidden="true" /> : null}

			<header className={s.bar}>
				<div className={s.greetBlock}>
					<p className={s.greet}>{greet(name, now)}</p>
				</div>

				<button
					type="button"
					className={s.search}
					onClick={() => setPaletteOpen(true)}
					aria-haspopup="dialog"
				>
					<Search size={16} strokeWidth={1.75} aria-hidden="true" />
					<span className={s.searchLabel}>Jump to</span>
					<kbd className={s.kbd}>⌘K</kbd>
				</button>

				<div className={s.right}>
					<div
						className={`${s.bellWrap} ${bellOpen ? s.bellWrapOpen : ""}`}
						ref={bell}
					>
						<button
							type="button"
							className={s.icon}
							onClick={openBell}
							aria-expanded={bellOpen}
							aria-label={
								unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
							}
						>
							<Bell size={18} strokeWidth={1.75} aria-hidden="true" />
							{unread > 0 ? (
								<span className={s.dot} aria-hidden="true">
									{unread > 9 ? "9+" : unread}
								</span>
							) : null}
						</button>

						{bellOpen ? (
							<div className={s.pop} role="dialog" aria-label="Notifications">
								<div className={s.popHead}>
									<span className={s.popTitle}>Notifications</span>
								</div>

								{arrivals.length === 0 ? (
									<p className={s.popEmpty}>Nothing yet.</p>
								) : (
									<ul className={s.popList}>
										{arrivals.map((row) => (
											<li key={row.id}>
												<button
													type="button"
													className={s.noteRead}
													onClick={() => {
														setBellOpen(false)
														void navigate("/wallet")
													}}
												>
													<span className={s.noteTop}>
														<span className={s.noteTitle}>{describe(row)}</span>
														<span className={s.noteAgo}>{when(row.at)}</span>
													</span>
													<span className={s.noteBody}>
														{hideAmounts ? MASK : amount(Number(row.amount), row.asset)}
													</span>
												</button>
											</li>
										))}
									</ul>
								)}
							</div>
						) : null}
					</div>

					<Link to="/settings" className={s.avatar} aria-label="Settings">
						{(name || handle || "?").slice(0, 1).toUpperCase()}
					</Link>
				</div>
			</header>

			<CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
		</>
	)
}
