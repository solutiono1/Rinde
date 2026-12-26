import { Link } from "react-router-dom"
import styles from "./Legal.module.css"

type Row = { name: string; what: string; life: string }
type Section = { heading: string; body: string[]; table?: Row[] }

type Doc = {
	title: string
	updated: string
	intro: string
	sections: Section[]
}

/* Written for what this build actually does, not for what the product plan
   says it will do one day.
 *
 * There is a server now: accounts, sessions, a PIN, keys held on our side,
 * calls out to MoonPay and to four other chains. The old version of this page
 * said none of that was true, which was correct when it was written and
 * became a lie the moment step 1 shipped. Anything that changes what is
 * collected or who sees it changes this page and the version string in
 * server/src/consent.ts on the same day. */

const UPDATED = "17 December 2026"

const TERMS: Doc = {
	title: "Terms of use",
	updated: UPDATED,
	intro:
		"Rinde is a testnet prototype built for Stellar Hacks: Full Orbit. By making an account you agree to what is below.",
	sections: [
		{
			heading: "What Rinde is",
			body: [
				"An account that takes value in from several blockchains and holds it as one balance you can spend, with a handle in place of an address.",
				"It runs on the Stellar test network and on the test networks of the chains it reads. Test network assets have no monetary value and cannot be exchanged for money. Nothing here moves real funds.",
			],
		},
		{
			heading: "What Rinde is not",
			body: [
				"Rinde is not a bank, your balance is not a deposit, and nothing shown in the product is insured by any scheme.",
				"Rinde is not a licensed money transmitter and does not give financial, investment, tax or legal advice.",
				"The yield shown comes from a test network venue. It is not a rate anyone is offering you.",
			],
		},
		{
			heading: "Who can use it",
			body: [
				"You must be 18 or over. We ask you to confirm that when you make an account, and we write down that you did.",
				"You are responsible for keeping your sign in details and your PIN to yourself. The PIN is what authorizes anything that moves money, and we cannot reverse a transaction once it is on a chain.",
				"Do not use the product to break the law, to attack the service or the networks it talks to, or to pretend to be someone else.",
			],
		},
		{
			heading: "Keys and custody",
			body: [
				"In this build the signing key for your Stellar address is generated on our server and stored encrypted with a key held by the same server. That is a development arrangement. It is not custody as a regulated custodian would mean it, and the product says so wherever it matters.",
				"The contracts behind Leash, Pledge and Split are deployed to testnet and have not been audited. There is no mainnet address for any of them, on purpose.",
			],
		},
		{
			heading: "Borrowing against your balance",
			body: [
				"Paying in dollars when your balance is in XLM does not sell the XLM. Rinde borrows the dollars from a lending pool and leaves your XLM in it as security. That is a loan, in your name, and it is the one part of Rinde that can cost you money while you do nothing.",
				"Interest accrues on what you owe, by the second, until it is repaid. The rate is the pool's and it moves. Rinde does not set it, cannot fix it, and does not guarantee it will stay where it was when you borrowed.",
				"If the value of what you put up falls far enough against what you owe, the pool can sell part of it to cover the debt. That decision belongs to the pool's own contract. It happens without asking you, it can happen while you are asleep, and Rinde cannot stop it or reverse it. You can avoid it only by repaying or by adding more.",
				"The lending pool is a third party. Its contract has been audited by others and not by us. If it fails, is exploited, or freezes withdrawals, what is in it is at risk, and that risk is yours and not ours to make good.",
				"On this build the pool is on testnet and the money is test money, so nothing above can cost you anything real. Every sentence in this section is written for the day that stops being true.",
			],
		},
		{
			heading: "Availability and changes",
			body: [
				"This is a prototype. It may be unavailable, it may lose state, and features may change or be removed without notice.",
				"We may update these terms. The date at the top changes when we do, and the version is recorded against your account so an old agreement is visibly old.",
			],
		},
		{
			heading: "Liability",
			body: [
				"The product is provided as is, without warranties of any kind, to the fullest extent the law allows.",
				"We are not liable for loss arising from use of a test network prototype, including loss of test assets or loss of data.",
			],
		},
		{
			heading: "Contact",
			body: [
				"Questions about these terms go to the project repository at github.com/solutiono1/rinde.",
			],
		},
	],
}

const PRIVACY: Doc = {
	title: "Privacy policy",
	updated: UPDATED,
	intro:
		"What Rinde holds about you, who else sees it, and how to get rid of it.",
	sections: [
		{
			heading: "What we hold",
			body: [
				"Your email address, your display name, your handle, and a hash of your password. We never store the password itself.",
				"A hash of your PIN, and a short lived record of each confirmation you give with it, so one confirmation cannot pay for a second payment.",
				"Your Stellar address and, in this build, its signing key, encrypted. Addresses on other chains if you use them.",
				"A log of each signing attempt: what was attempted, whether it went through, and the IP address and browser string the request came from. That log is what lets anyone, you included, see whether something was signed in your name.",
				"One row per sign in session, holding a hash of the session token, the IP address and the browser string. The token itself is never stored, so a copy of our database does not let anybody sign in as you.",
				"Arrival jobs and cash out records: amounts, chains, transaction references and their state.",
			],
		},
		{
			heading: "What we do not hold",
			body: [
				"No advertising trackers, no analytics pixels, no session recording. There is no third party script on any page of this product.",
				"No card numbers and no bank details. Cashing out hands that part to MoonPay, who hold it under their own policy.",
				"We do not sell or share personal data with advertisers. There is nobody to sell it to and no intention to find one.",
			],
		},
		{
			heading: "Why we hold it",
			body: [
				"To give you an account and keep you signed in, to let somebody send to your handle, to sign what you ask us to sign, and to show you an honest history of it.",
				"The signing log is kept for security. It is the only record that can answer a question about something moving when you did not ask for it.",
			],
		},
		{
			heading: "How long we hold it",
			body: [
				"A session lasts seven days without being used, and it rotates after a day, so the token in your browser is rarely the one you were first given. Thirty days after a session expires or you sign out, the row and its IP address are deleted.",
				"A signing attempt is kept for 180 days and then deleted, IP address and browser string with it. That is long enough to answer a question about something moving, and not longer.",
				"Everything else is kept while the account exists and goes when you delete it. A sweep runs every few hours rather than when somebody remembers.",
			],
		},
		{
			heading: "Who else sees it",
			body: [
				"Google, if you sign in with Google. They tell us your address, your name and a subject id, and nothing else.",
				"Public blockchains. Stellar testnet transactions are public and permanent by design, as are the chains Rinde watches for arrivals. We cannot remove them, and nor can you.",
				"The services the product talks to, which see your IP address because your browser or our server contacts them: Google Fonts, Stellar Horizon and the Soroban RPC, public RPC endpoints on Ethereum Sepolia, Base Sepolia, Polygon Amoy and Solana devnet, and MoonPay if you start a cash out.",
				"Resend, if a verification email is sent, sees your address in order to deliver it.",
			],
		},
		{
			heading: "Email",
			body: [
				"Mail about your own account, such as confirming your address, is sent because you asked for the account.",
				"Anything else is off until you turn it on in Settings, and every one of those carries a one click link that stops them without signing in.",
			],
		},
		{
			heading: "Deleting your account",
			body: [
				"Settings has a Delete account button. It removes the account, the keys, the sessions, the PIN, the arrival jobs and the cash out records, and releases your handle so somebody else can take it.",
				"We keep one row saying a deletion happened and when, with no name or address in it, so the request can be shown to have been honoured.",
				"It refuses while money is still on chain, because deleting the account destroys the key and nobody could reach it afterwards. Move it out first.",
				"What is already on a public chain stays there. Nobody can delete that.",
			],
		},
		{
			heading: "Children",
			body: [
				"Rinde is for people aged 18 and over. We ask you to confirm your age before an account is made, and we do not knowingly hold data about children. If you believe a child has made an account, open an issue at github.com/solutiono1/rinde and it will be deleted.",
			],
		},
		{
			heading: "Cookies",
			body: [
				"One cookie, the one that keeps you signed in. The cookies page lists it and everything the browser stores alongside it.",
			],
		},
	],
}

const COOKIES: Doc = {
	title: "Cookie policy",
	updated: UPDATED,
	intro:
		"Rinde sets one cookie. This page lists it, and everything else the product keeps in your browser.",
	sections: [
		{
			heading: "The cookie",
			body: [
				"rinde_session is what keeps you signed in. It holds a random token and nothing about you. It is HttpOnly, so no script on the page can read it, SameSite=Lax, and Secure wherever the site is served over HTTPS. It lasts seven days, and signing out or deleting your account ends it immediately.",
				"It is strictly necessary: without it, every request would look like a stranger's and you could not have an account at all.",
			],
		},
		{
			heading: "What is kept in your browser",
			body: [
				"These are local storage, not cookies. They never leave your machine and clearing site data removes all of them.",
			],
			table: [
				{
					name: "rinde.session",
					what: "Which step of signing up you reached, and the account the demo mode shows",
					life: "Until you sign out or clear it",
				},
				{
					name: "rinde.accounts",
					what: "The last few accounts used on this browser, for the account switcher",
					life: "Until you clear it",
				},
				{
					name: "rinde.handles",
					what: "Handles taken in demo mode, so the same name is not offered twice",
					life: "Until you clear it",
				},
				{
					name: "rinde.demoFunded",
					what: "Whether the demo balance was topped up",
					life: "Until you clear it",
				},
				{
					name: "rinde.cookieNotice",
					what: "That you have read the notice, so it stops appearing",
					life: "Until you clear it",
				},
			],
		},
		{
			heading: "What we do not set",
			body: [
				"No analytics cookie, no advertising cookie, no third party pixel, no cross site tracker. Nothing here follows you to another site, and no third party script runs on any page.",
				"If that ever changes, nothing non essential will be set until you have said yes, and this page will say what it is before it is set.",
			],
		},
		{
			heading: "Third parties your browser contacts",
			body: [
				"Google Fonts serves the typefaces. Google sees your IP address when the font is fetched. It sets no cookie on this site.",
				"Stellar Horizon and the Soroban RPC answer questions about the chain. Starting a cash out sends you to MoonPay, who set their own cookies on their own site under their own policy.",
			],
		},
		{
			heading: "Turning them off",
			body: [
				"Blocking the session cookie in your browser is allowed and the product will simply not be able to sign you in.",
				"Clearing site data removes everything on this page that lives in your browser.",
			],
		},
	],
}

const DOCS = { terms: TERMS, privacy: PRIVACY, cookies: COOKIES }

export type LegalDoc = keyof typeof DOCS

export default function Legal({ doc }: { doc: LegalDoc }) {
	const content = DOCS[doc]

	return (
		<article className={styles.page}>
			<header className={styles.head}>
				<h1 className={`display-lg ${styles.title}`}>{content.title}</h1>
				<p className={styles.updated}>Last updated {content.updated}</p>
				<p className={styles.intro}>{content.intro}</p>
			</header>

			<div className={styles.body}>
				{content.sections.map((section) => (
					<section key={section.heading} className={styles.section}>
						<h2 className={styles.heading}>{section.heading}</h2>
						{section.body.map((paragraph) => (
							<p key={paragraph}>{paragraph}</p>
						))}
						{section.table ? (
							<table className={styles.table}>
								<thead>
									<tr>
										<th>Name</th>
										<th>What it is for</th>
										<th>How long</th>
									</tr>
								</thead>
								<tbody>
									{section.table.map((row) => (
										<tr key={row.name}>
											<td className={styles.mono}>{row.name}</td>
											<td>{row.what}</td>
											<td>{row.life}</td>
										</tr>
									))}
								</tbody>
							</table>
						) : null}
					</section>
				))}
			</div>

			<nav className={styles.more} aria-label="Other policies">
				{(Object.keys(DOCS) as LegalDoc[])
					.filter((key) => key !== doc)
					.map((key) => (
						<Link key={key} to={`/${key}`}>
							{DOCS[key].title}
						</Link>
					))}
			</nav>
		</article>
	)
}
