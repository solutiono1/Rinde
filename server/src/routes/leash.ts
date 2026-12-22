import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import {
	createLeash,
	leashesOf,
	getLeash,
	LEASH_REFUSALS,
	revokeLeash,
	spendLeash,
	type Leash,
} from "../contracts/leash.js"
import { accountAt, namesFor, resolvePerson } from "../contracts/people.js"
import { itemsFor, noteParty } from "../contracts/parties.js"
import { refusalFrom } from "../contracts/refusals.js"
import { env } from "../env.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"

/**
 * Leashes, on the deployed contract.
 *
 * Opening one sets the token's own allowance as well as writing the leash
 * down, so the cap is enforced twice and the money stays in the owner's
 * account until it is actually spent. That is why nothing here redeems from
 * the fund: a leash is permission, not a transfer.
 *
 * Only the spender can spend against one, because the contract asks for the
 * spender's signature. Rinde can do that when the spender is also a Rinde
 * account, and says plainly when it cannot.
 */

const AMOUNT = z.string().min(1).max(30)

export function leashRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	async function decorate(leashes: Leash[]) {
		const names = await namesFor(leashes.flatMap((l) => [l.owner, l.spender]))
		return leashes.map((leash) => ({
			...leash,
			ownerName: names[leash.owner] ?? null,
			spenderName: names[leash.spender] ?? null,
			/* One word for the screen, so no two places work it out from
			   three flags and disagree. */
			state: leash.revoked
				? "Cut"
				: leash.expired
					? "Ran out"
					: Number(leash.left) <= 0
						? "Used up"
						: "Live",
		}))
	}

	/**
	 * Leashes somebody opened for this account.
	 *
	 * The contract indexes by owner only, so these come from Rinde's own
	 * index of who was named, and every one is then read back off the ledger.
	 */
	async function heldBy(address: string) {
		const ids = await itemsFor(env.network, "leash", address, "spender")
		const found = await Promise.all(ids.map((id) => getLeash(env.network, id)))
		return found.filter((leash) => leash.spender === address)
	}

	/** Every leash this account opened, and every one opened for it. */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ leashes: [], held: [], ready: false })

		try {
			const [mine, held] = await Promise.all([
				leashesOf(env.network, account.publicKey),
				heldBy(account.publicKey),
			])
			return c.json({
				ready: true,
				leashes: await decorate(mine),
				held: await decorate(held),
			})
		} catch (error) {
			const said = refusalFrom(error, LEASH_REFUSALS)
			if (said) return c.json({ ...said, leashes: [], held: [], ready: false }, 503)
			throw error
		}
	})

	app.get("/:id", async (c) => {
		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such leash." }, 404)
		try {
			const [leash] = await decorate([await getLeash(env.network, id)])
			return c.json({ leash })
		} catch (error) {
			const said = refusalFrom(error, LEASH_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/**
	 * Opens one, under the PIN.
	 *
	 * The grant is hashed against the spender, the cap and the expiry, so a
	 * confirmation for a small leash on one person cannot be spent opening a
	 * large one on somebody else.
	 */
	app.post("/", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				spender: z.string().min(1).max(120),
				cap: AMOUNT,
				/** Unix seconds. The contract refuses anything already past. */
				expiresAt: z.number().int().positive(),
				label: z.string().min(1).max(40),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Fill in the leash first." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			const spender = await resolvePerson(body.data.spender, env.network)

			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"leash.create",
				actionHash("leash.create", {
					spender: spender.address,
					cap: Number(body.data.cap).toFixed(7),
					expiresAt: body.data.expiresAt,
				}),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			const hash = await createLeash(
				account,
				{
					spender: spender.address,
					cap: body.data.cap,
					expiresAt: body.data.expiresAt,
					label: body.data.label,
				},
				meta(c),
			)
			/* The contract returns the new id, but a signed invoke only hands
			   back a hash, so the id is read off the owner's own list. Ids
			   only ever go up, so the newest is the one just made. */
			const after = await leashesOf(env.network, account.publicKey)
			const newest = after[0]
			if (newest && newest.spender === spender.address) {
				await noteParty(env.network, "leash", newest.id, spender.address, "spender")
			}

			return c.json({ hash, leashes: await decorate(after) })
		} catch (error) {
			const said = refusalFrom(error, LEASH_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/** Cuts one. Sets the token allowance to zero in the same call. */
	app.post("/:id/revoke", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Confirm with your PIN." }, 400)

		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such leash." }, 404)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			/* Read it first. The contract would refuse somebody else's leash
			   anyway, but refusing here means the grant is not burned on a
			   call that was never going to work. */
			const leash = await getLeash(env.network, id)
			if (leash.owner !== account.publicKey) {
				return c.json({ error: "That leash is not yours to cut." }, 403)
			}

			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"leash.revoke",
				actionHash("leash.revoke", { leash: id }),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			const hash = await revokeLeash(account, id, meta(c))
			return c.json({
				hash,
				leashes: await decorate(await leashesOf(env.network, account.publicKey)),
			})
		} catch (error) {
			const said = refusalFrom(error, LEASH_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/**
	 * Spending against a leash somebody opened for you.
	 *
	 * The contract wants the spender's signature, so this only works when
	 * the spender is a Rinde account. When it is not, there is nothing Rinde
	 * can do and the answer says so rather than failing at the ledger.
	 */
	app.post("/:id/spend", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				to: z.string().min(1).max(120),
				amount: AMOUNT,
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Say how much, and to whom." }, 400)

		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such leash." }, 404)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			const leash = await getLeash(env.network, id)
			if (leash.spender !== account.publicKey) {
				return c.json({ error: "That leash was not opened for you." }, 403)
			}
			const spender = await accountAt(leash.spender, env.network)
			if (!spender) {
				return c.json(
					{ error: "Only the person this leash was opened for can spend it." },
					403,
				)
			}

			const to = await resolvePerson(body.data.to, env.network)
			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"leash.spend",
				actionHash("leash.spend", {
					leash: id,
					to: to.address,
					amount: Number(body.data.amount).toFixed(7),
				}),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			const hash = await spendLeash(
				spender,
				{ id, to: to.address, amount: body.data.amount },
				meta(c),
			)
			const [after] = await decorate([await getLeash(env.network, id)])
			return c.json({ hash, leash: after })
		} catch (error) {
			const said = refusalFrom(error, LEASH_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	return app
}
