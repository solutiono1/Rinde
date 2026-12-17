import { Server, Api } from "@stellar/stellar-sdk/rpc"
const s = new Server("https://soroban-testnet.stellar.org")
const hash = process.argv[2]!
const got = await s.getTransaction(hash)
console.log(JSON.stringify(got, (k, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 3000))
