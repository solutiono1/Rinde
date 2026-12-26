import { Networks } from "@creit.tech/stellar-wallets-kit"

/**
 * The scaffold generates `clients/index.ts` from its own example contracts
 * and writes the network into it. Rinde calls none of those contracts, and
 * the generated bindings are 130 MB of node_modules that git rightly ignores,
 * so a fresh clone had nothing to import and the build died. The network is
 * read from the environment instead, which a clone always has, and which is
 * the same value the server is configured with.
 */
const options = {
	networkPassphrase: import.meta.env.PUBLIC_NETWORK_PASSPHRASE ?? Networks.TESTNET,
	rpcUrl: import.meta.env.PUBLIC_RPC_URL ?? "https://soroban-testnet.stellar.org",
	allowHttp: import.meta.env.PUBLIC_ALLOW_HTTP === "true",
}

type NetworkType = "mainnet" | "testnet" | "futurenet" | "local"

interface Network {
	id: NetworkType
	label: string
	passphrase: string
	rpcUrl: string
}

/**
 * The Stellar networks app-lib knows how to link to and fund on, keyed by
 * passphrase. Custom networks that `extends` one of these share its
 * passphrase, so they resolve to it too.
 */
const KNOWN_NETWORKS = {
	[Networks.PUBLIC]: "PUBLIC",
	[Networks.TESTNET]: "TESTNET",
	[Networks.FUTURENET]: "FUTURENET",
	[Networks.STANDALONE]: "LOCAL",
} as const

type StellarNetwork = (typeof KNOWN_NETWORKS)[keyof typeof KNOWN_NETWORKS]

/**
 * The network the app was built for, from the environment above. An
 * unrecognized passphrase is an error rather than a silent fallback to the
 * local network, because a frontend quietly pointing at the wrong chain is
 * worse than one that refuses to start.
 */
const stellarNetworkFor = (passphrase: string): StellarNetwork => {
	if (passphrase in KNOWN_NETWORKS) {
		return KNOWN_NETWORKS[passphrase as keyof typeof KNOWN_NETWORKS]
	}
	throw new Error(
		`Unsupported network passphrase: "${passphrase}". app-lib supports the local, testnet, futurenet, and mainnet passphrases.`,
	)
}

export const networkPassphrase = options.networkPassphrase
export const rpcUrl = options.rpcUrl
// Plain HTTP is only for a local chain, and off unless asked for
export const allowHttp = options.allowHttp
export const stellarNetwork = stellarNetworkFor(networkPassphrase)

const stellarEncode = (str: string) => {
	return str.replace(/\//g, "//").replace(/;/g, "/;")
}

/**
 * Stellar Lab's network state for a transaction-dashboard link. Lab also wants
 * a Horizon URL: SDF's public instance for the public networks, and the
 * quickstart container's root (where its Horizon is served) for local.
 */
const labNetwork = (): {
	host: string
	id: string
	label: string
	horizonUrl: string
} => {
	switch (stellarNetwork) {
		case "LOCAL":
			return {
				host: "http://localhost:8000/lab",
				id: "custom",
				label: "Custom",
				horizonUrl: new URL(rpcUrl).origin,
			}
		case "PUBLIC":
			return {
				host: "https://lab.stellar.org",
				id: "mainnet",
				label: "Mainnet",
				horizonUrl: "https://horizon.stellar.org",
			}
		case "FUTURENET":
			return {
				host: "https://lab.stellar.org",
				id: "futurenet",
				label: "Futurenet",
				horizonUrl: "https://horizon-futurenet.stellar.org",
			}
		case "TESTNET":
			return {
				host: "https://lab.stellar.org",
				id: "testnet",
				label: "Testnet",
				horizonUrl: "https://horizon-testnet.stellar.org",
			}
	}
}

export const labPrefix = () => {
	const lab = labNetwork()
	return `${lab.host}/transaction-dashboard?$=network$id=${lab.id}&label=${lab.label}&horizonUrl=${stellarEncode(lab.horizonUrl)}&rpcUrl=${stellarEncode(rpcUrl)}&passphrase=${stellarEncode(networkPassphrase)};`
}

const networkToId = (network: StellarNetwork): NetworkType => {
	switch (network) {
		case "PUBLIC":
			return "mainnet"
		case "TESTNET":
			return "testnet"
		case "FUTURENET":
			return "futurenet"
		case "LOCAL":
			return "local"
	}
}

export const network: Network = {
	id: networkToId(stellarNetwork),
	label: stellarNetwork.toLowerCase(),
	passphrase: networkPassphrase,
	rpcUrl: rpcUrl,
}
