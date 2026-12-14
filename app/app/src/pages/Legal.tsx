import styles from "./Legal.module.css"

type Section = { heading: string; body: string[] }

type Doc = {
	title: string
	updated: string
	intro: string
	sections: Section[]
}

/* Written for what this build actually is. It is a testnet prototype with no
   backend, no custody of real funds and no accounts on a server. Nothing here
   claims more than that, and nothing here is legal advice. */

const TERMS: Doc = {
	title: "Terms of use",
	updated: "14 December 2026",
	intro:
		"Rinde is a testnet prototype built for Stellar Hacks: Full Orbit. By using it you agree to the terms below.",
	sections: [
		{
			heading: "What Rinde is",
			body: [
				"Rinde is a demonstration of a multichain account that receives value from several blockchains and holds it as one spendable balance.",
				"It runs on the Stellar test network. Test network assets have no monetary value and cannot be exchanged for money.",
			],
		},
		{
			heading: "What Rinde is not",
			body: [
				"Rinde is not a bank. It does not take deposits, it is not a licensed money transmitter, and no balance shown in the product is insured by any deposit scheme.",
				"Rinde does not give financial, investment, tax or legal advice. Any yield figure shown in the product is illustrative and comes from a test network, not from a real fund.",
			],
		},
		{
			heading: "Your responsibilities",
			body: [
				"You are responsible for keeping your sign in details and your PIN private.",
				"You agree not to use the product to break the law, to attack the service or the networks it talks to, or to pretend to be someone else.",
				"You must be at least 18 years old to use this build.",
			],
		},
		{
			heading: "Availability and changes",
			body: [
				"This is a prototype. It may be unavailable, it may lose state, and features may change or be removed without notice.",
				"We may update these terms. The date at the top of this page changes when we do.",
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
	title: "Privacy and cookies",
	updated: "14 December 2026",
	intro:
		"This page explains what Rinde does with data in this build. It is short because this build collects very little.",
	sections: [
		{
			heading: "What we collect",
			body: [
				"Account details you type into the product, such as an email address, a handle and a PIN. In this build these stay in your browser. There is no Rinde server storing them.",
				"Public blockchain data. Transactions you make on the Stellar test network are public and permanent by design. We do not control that and we cannot remove them.",
			],
		},
		{
			heading: "What we do not collect",
			body: [
				"We do not run advertising trackers, analytics pixels or session recording in this build.",
				"We do not sell or share personal data with advertisers.",
			],
		},
		{
			heading: "Cookies and local storage",
			body: [
				"This build uses browser local storage to remember your session and your onboarding progress. That is what keeps you signed in between page loads.",
				"It sets no advertising or analytics cookies. If that changes, this page changes first and you will be asked to consent before any non essential cookie is set.",
			],
		},
		{
			heading: "Third party services",
			body: [
				"The product loads fonts from Google Fonts and talks to public Stellar test network endpoints. Those services see your IP address when your browser contacts them.",
				"Connecting an external wallet hands that wallet provider whatever it asks for. Read the policy of the wallet you connect.",
			],
		},
		{
			heading: "Deleting your data",
			body: [
				"Clearing your browser storage for this site removes everything this build holds about you.",
				"To ask for deletion of anything else, open an issue at github.com/solutiono1/rinde and we will confirm what exists and remove it.",
			],
		},
		{
			heading: "Children",
			body: [
				"This build is for people aged 18 and over. We do not knowingly collect data from children.",
			],
		},
	],
}

export default function Legal({ doc }: { doc: "terms" | "privacy" }) {
	const content = doc === "terms" ? TERMS : PRIVACY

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
					</section>
				))}
			</div>
		</article>
	)
}
