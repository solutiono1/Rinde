import { useEffect, useState } from "react"
import { Check, Copy, ExternalLink } from "lucide-react"
import PageHead from "../components/app/PageHead"
import {
	ACCOUNT_WASM_HASH,
	CONTRACTS,
	EXPLORER,
	NETWORK,
	readLiveness,
	type ContractLiveness,
} from "../lib/contracts"
import s from "../styles/app-page.module.css"
import t from "./Debug.module.css"

/**
 * The contracts, as they actually are.
 *
 * Not a list typed out by hand. Every card here asks the ledger whether that
 * address holds a contract instance and what code it is running, so the page
 * cannot claim something is deployed after it stops being true.
 */

type State = Record<string, ContractLiveness | "reading">

export default function Debug() {
	const [state, setState] = useState<State>({})
	const [copied, setCopied] = useState<string | null>(null)

	useEffect(() => {
		let cancelled = false
		setState(Object.fromEntries(CONTRACTS.map((c) => [c.key, "reading"])))

		for (const contract of CONTRACTS) {
			void readLiveness(contract.id).then((answer) => {
				if (!cancelled) {
					setState((old) => ({ ...old, [contract.key]: answer }))
				}
			})
		}
		return () => {
			cancelled = true
		}
	}, [])

	function copy(id: string) {
		navigator.clipboard?.writeText(id).then(
			() => {
				setCopied(id)
				window.setTimeout(() => setCopied(null), 1600)
			},
			() => setCopied(null),
		)
	}

	return (
		<div className={s.page}>
			<PageHead
				icon="link"
				title="Contracts"
				sub={`What Rinde runs on Stellar ${NETWORK}, read from the ledger.`}
			/>

			<div className={s.grid2}>
				{CONTRACTS.map((contract) => {
					const answer = state[contract.key]
					return (
						<section key={contract.key} className={s.card}>
							<div className={s.cardHead}>
								<h2 className={s.cardTitle}>{contract.name}</h2>
								<Status answer={answer} />
							</div>

							<p className={s.empty}>{contract.what}</p>

							<div className={t.idRow}>
								<code className={t.id}>
									{contract.id.slice(0, 10)}…{contract.id.slice(-8)}
								</code>
								<button
									type="button"
									className="btn-link"
									onClick={() => copy(contract.id)}
								>
									{copied === contract.id ? (
										<Check size={14} strokeWidth={2} aria-hidden="true" />
									) : (
										<Copy size={14} strokeWidth={2} aria-hidden="true" />
									)}
									{copied === contract.id ? "Copied" : "Copy"}
								</button>
								<a
									className="btn-link"
									href={`${EXPLORER}/${contract.id}`}
									target="_blank"
									rel="noreferrer"
								>
									Explorer
									<ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
								</a>
							</div>

							<Detail answer={answer} />
						</section>
					)
				})}
			</div>

			<section className={`${s.card} ${s.cardTint}`}>
				<div className={s.cardHead}>
					<h2 className={s.cardTitle}>Reading this page</h2>
				</div>
				<p className={s.empty}>
					Every address above was asked for its own instance entry, with no
					signing and no account. Live means the ledger answered. The code hash
					is what that address is running right now.
				</p>
				<p className={s.cardNote}>
					Account contracts are opened one per person from code hash{" "}
					<code>
						{ACCOUNT_WASM_HASH.slice(0, 12)}…{ACCOUNT_WASM_HASH.slice(-8)}
					</code>
					. The one shown here is the first, kept as a reference.
				</p>
				<p className={s.cardNote}>
					Testnet. The money is test money and the contracts have not been
					audited.
				</p>
			</section>
		</div>
	)
}

function Status({ answer }: { answer: ContractLiveness | "reading" | undefined }) {
	if (!answer || answer === "reading") {
		return <span className={s.pill}>Reading</span>
	}
	if (answer.live) {
		return <span className={`${s.pill} ${s.pillLive}`}>Live</span>
	}
	return <span className={`${s.pill} ${s.pillWarn}`}>Not found</span>
}

function Detail({ answer }: { answer: ContractLiveness | "reading" | undefined }) {
	if (!answer || answer === "reading") {
		return <p className={s.cardNote}>Asking the ledger.</p>
	}
	if (answer.problem) {
		/* The chain could not be reached. Saying "not deployed" here would be
		   a guess dressed up as a fact. */
		return <p className={s.cardNote}>Could not reach the network to check.</p>
	}
	if (!answer.live) {
		return <p className={s.cardNote}>No instance at that address.</p>
	}
	return (
		<dl className={t.facts}>
			<div>
				<dt>Last written</dt>
				<dd>Ledger {answer.ledger}</dd>
			</div>
			<div>
				<dt>Code</dt>
				<dd>
					{answer.wasmHash
						? `${answer.wasmHash.slice(0, 10)}…${answer.wasmHash.slice(-6)}`
						: "Native"}
				</dd>
			</div>
		</dl>
	)
}
