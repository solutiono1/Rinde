import { useCallback, useEffect, useState } from "react"
import { ArrowUpRight, ShoppingCart } from "lucide-react"
import PageHead from "../components/app/PageHead"
import Unreachable from "../components/app/Unreachable"
import { api, ApiError, ApiUnreachable, type StockFromServer } from "../lib/api"
import { amount as written, units } from "../lib/money"
import s from "../styles/app-page.module.css"
import o from "./Stock.module.css"

/* The half of the idea that needed something to point at.
   A balance that keeps earning is one claim. Spending the thing you are
   trying to keep is the other, and it only means anything once there is a
   thing worth keeping. This is that screen: what you hold, and a way to pay
   someone out of it without selling it first.

   The disclosure comes from the server with the numbers rather than being
   written here, so a screen cannot show the balance and leave the warning
   behind. */

/** Stellar public keys: 56 characters, base32, starting with G. */
const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/

type Done = { paid: string; sold: string; hash: string }

export default function Stock() {
	const [state, setState] = useState<StockFromServer | null>(null)
	const [unreachable, setUnreachable] = useState(false)

	const [buyAmount, setBuyAmount] = useState("")
	const [buyPin, setBuyPin] = useState("")
	const [buyError, setBuyError] = useState("")

	const [address, setAddress] = useState("")
	const [payAmount, setPayAmount] = useState("")
	const [memo, setMemo] = useState("")
	const [payPin, setPayPin] = useState("")
	const [payError, setPayError] = useState("")

	const [busy, setBusy] = useState(false)
	const [done, setDone] = useState<Done | null>(null)
	const [bought, setBought] = useState<string | null>(null)

	const read = useCallback(async () => {
		try {
			setState(await api.stock())
			setUnreachable(false)
		} catch (error) {
			if (error instanceof ApiUnreachable) setUnreachable(true)
		}
	}, [])

	useEffect(() => {
		void read()
	}, [read])

	if (unreachable) return <Unreachable onRetry={() => void read()} />

	const held = Number(state?.held ?? 0)
	const bid = state?.quote?.bid === null ? null : Number(state?.quote?.bid ?? 0)
	const ask = state?.quote?.ask === null ? null : Number(state?.quote?.ask ?? 0)
	const code = state?.asset?.code ?? "share"

	/* What paying this much would cost, worked out the same way the server
	   works it out, so the screen does not promise a different number. */
	const costs = bid && Number(payAmount) > 0 ? (Number(payAmount) / bid) * 1.01 : null

	async function buy() {
		setBuyError("")
		setBought(null)
		const value = Number(buyAmount)
		if (!(value > 0)) {
			setBuyError("Enter an amount above zero.")
			return
		}
		setBusy(true)
		try {
			const amount = value.toFixed(7)
			const grant = await api.verifyPin(buyPin, "stock.buy", { amount })
			const result = await api.stockBuy(grant.grant, amount)
			setBought(result.hash)
			setBuyAmount("")
			setBuyPin("")
			await read()
		} catch (error) {
			setBuyError(
				error instanceof ApiError ? error.message : "That did not go through.",
			)
		} finally {
			setBusy(false)
		}
	}

	async function spend() {
		setPayError("")
		setDone(null)
		if (!STELLAR_ADDRESS.test(address)) {
			setPayError("That is not a Stellar address. They are 56 characters and start with G.")
			return
		}
		const value = Number(payAmount)
		if (!(value > 0)) {
			setPayError("Enter an amount above zero.")
			return
		}
		if (new TextEncoder().encode(memo.trim()).length > 28) {
			setPayError("A memo can be 28 characters at most.")
			return
		}
		setBusy(true)
		try {
			const amount = value.toFixed(7)
			const destination = address.trim().toUpperCase()
			const grant = await api.verifyPin(payPin, "stock.spend", { destination, amount })
			const result = await api.stockSpend(grant.grant, destination, amount, memo.trim())
			setDone(result)
			setAddress("")
			setPayAmount("")
			setMemo("")
			setPayPin("")
			await read()
		} catch (error) {
			setPayError(
				error instanceof ApiError ? error.message : "That did not go through.",
			)
		} finally {
			setBusy(false)
		}
	}

	if (state && !state.configured) {
		return (
			<div className={s.page}>
				<PageHead icon="chart" title="Shares" sub="Not on this network." />
				<section className={s.card}>
					<p className={s.rowMeta}>{state.note}</p>
				</section>
			</div>
		)
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="chart"
				title="Shares"
				sub="Hold it. Pay out of it without selling it first."
			/>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>What you hold</h2>
				</div>
				<div className={o.holding}>
					<span className={s.amount}>{units(held)}</span>
					<span className={o.code}>{code}</span>
				</div>
				<div className={o.quote}>
					<div>
						<span className={s.label}>Worth now</span>
						<div className={s.rowLabel}>
							{state?.worth ? written(Number(state.worth), "XLM") : "no bid"}
						</div>
					</div>
					<div>
						<span className={s.label}>Sells at</span>
						<div className={s.rowLabel}>{bid ? written(bid, "XLM") : "nobody bidding"}</div>
					</div>
					<div>
						<span className={s.label}>Buys at</span>
						<div className={s.rowLabel}>{ask ? written(ask, "XLM") : "nobody selling"}</div>
					</div>
				</div>
				{state?.disclosure ? <p className={s.cardNote}>{state.disclosure}</p> : null}
			</section>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Buy</h2>
				</div>
				<label className={s.label} htmlFor="stock-buy">
					Amount in XLM
				</label>
				<div className={o.row}>
					<input
						id="stock-buy"
						className="rinde-input"
						inputMode="decimal"
						placeholder="0.00"
						value={buyAmount}
						onChange={(e) => setBuyAmount(e.target.value)}
					/>
					<input
						className="rinde-input"
						type="password"
						inputMode="numeric"
						autoComplete="off"
						placeholder="PIN"
						value={buyPin}
						onChange={(e) => setBuyPin(e.target.value)}
					/>
					<button
						type="button"
						className="btn-primary"
						onClick={() => void buy()}
						disabled={busy}
					>
						<ShoppingCart size={16} strokeWidth={2} aria-hidden="true" />
						Buy
					</button>
				</div>
				{buyError ? <p className={s.error}>{buyError}</p> : null}
				{bought ? (
					<p className={s.cardNote}>
						Bought.{" "}
						<a
							className={s.mono}
							href={`https://stellar.expert/explorer/testnet/tx/${bought}`}
							target="_blank"
							rel="noreferrer"
						>
							{bought.slice(0, 12)}
						</a>
					</p>
				) : null}
			</section>

			<section className={s.card}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Pay someone out of it</h2>
				</div>
				<label className={s.label} htmlFor="stock-to">
					Their Stellar address
				</label>
				<input
					id="stock-to"
					className="rinde-input"
					placeholder="G..."
					value={address}
					onChange={(e) => setAddress(e.target.value)}
				/>
				<label className={s.label} htmlFor="stock-amount">
					They receive, in XLM
				</label>
				<div className={o.row}>
					<input
						id="stock-amount"
						className="rinde-input"
						inputMode="decimal"
						placeholder="0.00"
						value={payAmount}
						onChange={(e) => setPayAmount(e.target.value)}
					/>
					<input
						className="rinde-input"
						placeholder="Memo"
						value={memo}
						onChange={(e) => setMemo(e.target.value)}
					/>
					<input
						className="rinde-input"
						type="password"
						inputMode="numeric"
						autoComplete="off"
						placeholder="PIN"
						value={payPin}
						onChange={(e) => setPayPin(e.target.value)}
					/>
					<button
						type="button"
						className="btn-primary"
						onClick={() => void spend()}
						disabled={busy}
					>
						<ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
						Pay
					</button>
				</div>
				{costs ? (
					<p className={s.cardNote}>
						About {units(costs)} {code} at most. Only what the market fills is
						spent.
					</p>
				) : null}
				{payError ? <p className={s.error}>{payError}</p> : null}
				{done ? (
					<p className={s.cardNote}>
						Paid {written(Number(done.paid), "XLM")} for {units(Number(done.sold))}{" "}
						{code}.{" "}
						<a
							className={s.mono}
							href={`https://stellar.expert/explorer/testnet/tx/${done.hash}`}
							target="_blank"
							rel="noreferrer"
						>
							{done.hash.slice(0, 12)}
						</a>
					</p>
				) : null}
			</section>
		</div>
	)
}
