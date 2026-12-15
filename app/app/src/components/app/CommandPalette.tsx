import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
	ArrowUpRight,
	Check,
	CornerDownLeft,
	Eye,
	EyeOff,
	House,
	LifeBuoy,
	Link2,
	PieChart,
	PiggyBank,
	Plus,
	Search,
	Settings,
	Split,
	Wallet,
	type LucideIcon,
} from "lucide-react"
import { useMockAccount } from "../../providers/MockAccountProvider"
import s from "./CommandPalette.module.css"

/* Jump to, the way Comparta and Haawi do it: one field, pages first, then
   the things you can do, then your own activity. Keyboard only if you like. */

type Entry = {
	id: string
	label: string
	hint: string
	keywords: string
	icon: LucideIcon
	group: "Pages" | "Actions" | "Activity"
	run: () => void
}

export default function CommandPalette({
	open,
	onClose,
}: {
	open: boolean
	onClose: () => void
}) {
	const navigate = useNavigate()
	const { activity, chains, hideAmounts, toggleHideAmounts, markAllRead, unread } =
		useMockAccount()
	const [query, setQuery] = useState("")
	const [cursor, setCursor] = useState(0)
	const [flash, setFlash] = useState("")
	const input = useRef<HTMLInputElement>(null)
	const list = useRef<HTMLDivElement>(null)

	const entries = useMemo<Entry[]>(() => {
		const go = (to: string) => () => {
			onClose()
			navigate(to)
		}

		const pages: Entry[] = [
			["/home", "Home", "Balance and activity", "dashboard start", House],
			["/wallet", "Wallet", "Assets, chains, addresses", "assets tokens balance", Wallet],
			["/earn", "Earn", "Where your money earns", "yield benji apy interest", PiggyBank],
			["/send", "Send", "Pay a handle", "pay transfer money out", ArrowUpRight],
			["/split", "Split", "Share a bill", "bill friends share", Split],
			["/leash", "Leash", "Spend caps for other people", "allowance cap limit", Link2],
			["/pledge", "Pledge", "Lock money behind a goal", "commit goal stake", PieChart],
			["/arrive", "Add money", "Cash, crypto or a card", "deposit fund top up cash out", Plus],
			["/send-out", "Send out", "To an address on a chain", "withdraw out address chain stellar", Plus],
			["/settings", "Settings", "Account and security", "profile account pin", Settings],
			["/debug", "Contracts", "What Rinde runs on Stellar", "developer soroban contract", LifeBuoy],
		].map(([to, label, hint, keywords, icon]) => ({
			id: `page:${to as string}`,
			label: label as string,
			hint: hint as string,
			keywords: keywords as string,
			icon: icon as LucideIcon,
			group: "Pages" as const,
			run: go(to as string),
		}))

		const stellar = chains.find((c) => c.name === "Stellar")

		const actions: Entry[] = [
			{
				id: "act:hide",
				label: hideAmounts ? "Show amounts" : "Hide amounts",
				hint: "Mask every number on screen",
				keywords: "privacy mask balance eye",
				icon: hideAmounts ? Eye : EyeOff,
				group: "Actions",
				run: () => {
					toggleHideAmounts()
					onClose()
				},
			},
			{
				id: "act:read",
				label: "Mark notifications read",
				hint: unread > 0 ? `${unread} unread` : "Nothing unread",
				keywords: "bell alerts clear",
				icon: Check,
				group: "Actions",
				run: () => {
					markAllRead()
					onClose()
				},
			},
		]

		if (stellar?.address) {
			actions.push({
				id: "act:copy",
				label: "Copy my Stellar address",
				hint: `${stellar.address.slice(0, 6)}…${stellar.address.slice(-4)}`,
				keywords: "address receive deposit public key",
				icon: Check,
				group: "Actions",
				run: () => {
					navigator.clipboard?.writeText(stellar.address as string)
					setFlash("Address copied")
					window.setTimeout(() => setFlash(""), 1400)
				},
			})
		}

		const events: Entry[] = activity.slice(0, 8).map((e) => ({
			id: `ev:${e.id}`,
			label: e.label,
			hint: `${e.date} · ${e.amount >= 0 ? "+" : "-"}$${Math.abs(e.amount).toFixed(2)}`,
			keywords: `${e.kind} ${e.txRef} payment`,
			icon: ArrowUpRight,
			group: "Activity",
			run: go("/wallet"),
		}))

		return [...pages, ...actions, ...events]
	}, [
		activity,
		chains,
		hideAmounts,
		markAllRead,
		navigate,
		onClose,
		toggleHideAmounts,
		unread,
	])

	const shown = useMemo(() => {
		const q = query.trim().toLowerCase()
		if (!q) return entries
		return entries.filter((e) =>
			`${e.label} ${e.hint} ${e.keywords}`.toLowerCase().includes(q),
		)
	}, [entries, query])

	useEffect(() => {
		if (open) {
			setQuery("")
			setCursor(0)
			setFlash("")
			input.current?.focus()
		}
	}, [open])

	useEffect(() => {
		setCursor(0)
	}, [query])

	/* Keep the highlighted row inside the scroll box. */
	useEffect(() => {
		const el = list.current?.querySelector<HTMLElement>(`[data-i="${cursor}"]`)
		el?.scrollIntoView({ block: "nearest" })
	}, [cursor])

	if (!open) return null

	function onKeyDown(e: React.KeyboardEvent) {
		if (e.key === "Escape") {
			e.preventDefault()
			onClose()
			return
		}
		if (e.key === "ArrowDown") {
			e.preventDefault()
			setCursor((c) => (shown.length ? (c + 1) % shown.length : 0))
			return
		}
		if (e.key === "ArrowUp") {
			e.preventDefault()
			setCursor((c) => (shown.length ? (c - 1 + shown.length) % shown.length : 0))
			return
		}
		if (e.key === "Enter") {
			e.preventDefault()
			shown[cursor]?.run()
		}
	}

	let group = ""

	return (
		<div
			className={s.backdrop}
			onMouseDown={(e) => {
				if (e.target === e.currentTarget) onClose()
			}}
		>
			<div
				className={s.panel}
				role="dialog"
				aria-modal="true"
				aria-label="Jump to"
				onKeyDown={onKeyDown}
			>
				<div className={s.field}>
					<Search size={18} strokeWidth={1.75} aria-hidden="true" />
					<input
						ref={input}
						className={s.input}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Jump to a page, an action, a payment"
						aria-label="Search Rinde"
						autoComplete="off"
						spellCheck={false}
					/>
					<kbd className={s.kbd}>Esc</kbd>
				</div>

				<div className={s.results} ref={list}>
					{shown.length === 0 ? (
						<p className={s.none}>Nothing matches that.</p>
					) : (
						shown.map((entry, i) => {
							const head = entry.group !== group ? entry.group : null
							group = entry.group
							const Icon = entry.icon
							return (
								<div key={entry.id}>
									{head ? <div className={s.group}>{head}</div> : null}
									<button
										type="button"
										data-i={i}
										className={i === cursor ? s.rowOn : s.row}
										onMouseMove={() => setCursor(i)}
										onClick={entry.run}
									>
										<span className={s.rowIcon}>
											<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
										</span>
										<span className={s.rowText}>
											<span className={s.rowLabel}>{entry.label}</span>
											<span className={s.rowHint}>{entry.hint}</span>
										</span>
										{i === cursor ? (
											<CornerDownLeft
												size={14}
												strokeWidth={1.75}
												className={s.enter}
												aria-hidden="true"
											/>
										) : null}
									</button>
								</div>
							)
						})
					)}
				</div>

				<div className={s.foot}>
					<span aria-live="polite">{flash || `${shown.length} results`}</span>
					<span className={s.footKeys}>
						<kbd className={s.kbd}>↑</kbd>
						<kbd className={s.kbd}>↓</kbd>
						to move
						<kbd className={s.kbd}>↵</kbd>
						to open
					</span>
				</div>
			</div>
		</div>
	)
}
