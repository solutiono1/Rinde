import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import { namesFor, resolvePerson } from "../contracts/people.js"
import {
	createPledge,
	getPledge,
	KEEPER_GRACE_SECONDS,
	PLEDGE_REFUSALS,
	PLEDGE_STAGE,
	pledgesOf,
	resolvePledge,
	type Pledge,
} from "../contracts/pledge.js"
import { itemsFor, noteParty } from "../contracts/parties.js"
import { refusalFrom } from "../contracts/refusals.js"
import { env } from "../env.js"
import { coverPayment } from "../fund/spend.js"
import { FundUnavailable } from "../fund/types.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"

/**
 * Pledges, on the deployed contract.
 *
 * Creating one moves money: the contract takes it and holds it. So unlike a
 * leash, this redeems from the fund first, under the pledge's own grant, the
 * same way a payment does. Nobody is asked to take money out of the fund
 * before making a promise.
 *
 * Resolving is signed by the witness and nobody else, which is the point of
 * the whole thing. The route refuses it from anybody but the named witness
 * before it burns the grant.
 */

export function pledgeRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	async function decorate(pledges: Pledge[], me: string) {
		const names = await namesFor(
			pledges.flatMap((p) => [p.owner, p.witness, p.forfeitTo]),
		)
		return pledges.map((pledge) => ({
			...pledge,
			stage: PLEDGE_STAGE[pledge.status],
			ownerName: names[pledge.owner] ?? null,
			witnessName: names[pledge.witness] ?? null,
			forfeitToName: names[pledge.forfeitTo] ?? null,
			mine: pledge.owner === me,
			/* The one flag the screen needs to decide whether to show a
			   button: you witness it, the deadline has passed, nothing has
			   been decided yet. */
			yoursToCall:
				pledge.witness === me && pledge.resolvable && pledge.status === "pending",
		}))
	}

	/**
	 * Pledges you are the witness on.
	 *
	 * The contract indexes by owner only, so these come from Rinde's own
	 * index of who was named, and each is read back off the ledger.
	 */
	async function witnessedBy(address: string) {
		const ids = await itemsFor(env.network, "pledge", address, "witness")
		const found = await Promise.all(ids.map((id) => getPledge(env.network, id)))
		return found.filter((pledge) => pledge.witness === address)
	}

	/** Pledges you made, and pledges you are the witness on. */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ pledges: [], witnessing: [], ready: false })

		try {
			const [mine, witnessing] = await Promise.all([
				pledgesOf(env.network, account.publicKey),
				witnessedBy(account.publicKey),
			])
			return c.json({
				ready: true,
				graceSeconds: KEEPER_GRACE_SECONDS,
				pledges: await decorate(mine, account.publicKey),
				witnessing: await decorate(witnessing, account.publicKey),
			})
		} catch (error) {
			const said = refusalFrom(error, PLEDGE_REFUSALS)
			if (said) return c.json({ ...said, pledges: [], witnessing: [], ready: false }, 503)
			throw error
		}
	})

	app.get("/:id", async (c) => {
		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such pledge." }, 404)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		try {
			const [pledge] = await decorate(
				[await getPledge(env.network, id)],
				account?.publicKey ?? "",
			)
			return c.json({ pledge })
		} catch (error) {
			const said = refusalFrom(error, PLEDGE_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/** Makes one, under the PIN. The money leaves here. */
	app.post("/", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				amount: z.string().min(1).max(30),
				goal: z.string().min(1).max(60),
				witness: z.string().min(1).max(120),
				forfeitTo: z.string().min(1).max(120),
				/** Unix seconds. Nothing resolves before this, not even for you. */
				deadline: z.number().int().positive(),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Fill in the pledge first." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			const witness = await resolvePerson(body.data.witness, env.network)
			const forfeitTo = await resolvePerson(body.data.forfeitTo, env.network)

			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"pledge.create",
				actionHash("pledge.create", {
					amount: Number(body.data.amount).toFixed(7),
					witness: witness.address,
					forfeitTo: forfeitTo.address,
					deadline: body.data.deadline,
				}),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			/* The contract is about to take this out of the account, so the
			   cash has to be there. Redeem exactly the shortfall under this
			   pledge's own grant, like a payment does. */
			let covered
			try {
				covered = await coverPayment(
					account,
					Number(body.data.amount).toFixed(7),
					meta(c),
				)
			} catch (error) {
				if (error instanceof FundUnavailable) {
					return c.json({ error: "The venue could not be reached. Nothing moved." }, 503)
				}
				throw error
			}
			if (!covered.ok) {
				return c.json({ error: "That is more than you have.", short: covered.short }, 400)
			}

			const hash = await createPledge(
				account,
				{
					amount: body.data.amount,
					goal: body.data.goal,
					witness: witness.address,
					forfeitTo: forfeitTo.address,
					deadline: body.data.deadline,
				},
				meta(c),
			)
			/* Same as a leash: the id comes back off the owner's own list,
			   because a signed invoke hands back a hash and nothing else. */
			const after = await pledgesOf(env.network, account.publicKey)
			const newest = after[0]
			if (newest && newest.witness === witness.address) {
				await noteParty(env.network, "pledge", newest.id, witness.address, "witness")
				await noteParty(env.network, "pledge", newest.id, forfeitTo.address, "forfeit")
			}

			return c.json({
				hash,
				redeemed: covered.redeemed,
				redeemHash: covered.hash,
				pledges: await decorate(after, account.publicKey),
			})
		} catch (error) {
			const said = refusalFrom(error, PLEDGE_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/**
	 * The witness speaking.
	 *
	 * Refused here if you are not the witness, so a grant is not burned on a
	 * call the contract was always going to reject, and refused if the
	 * deadline has not passed for the same reason.
	 */
	app.post("/:id/resolve", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200), kept: z.boolean() })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Say whether it was kept." }, 400)

		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such pledge." }, 404)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			const pledge = await getPledge(env.network, id)
			if (pledge.witness !== account.publicKey) {
				return c.json({ error: "Only the witness can call that one." }, 403)
			}
			if (pledge.status !== "pending") {
				return c.json({ error: PLEDGE_REFUSALS[6]! }, 400)
			}
			if (!pledge.resolvable) {
				return c.json({ error: PLEDGE_REFUSALS[7]! }, 400)
			}

			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"pledge.resolve",
				actionHash("pledge.resolve", { pledge: id, kept: body.data.kept }),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			const hash = await resolvePledge(account, id, body.data.kept, meta(c))
			const [after] = await decorate([await getPledge(env.network, id)], account.publicKey)
			return c.json({ hash, pledge: after })
		} catch (error) {
			const said = refusalFrom(error, PLEDGE_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	return app
}
