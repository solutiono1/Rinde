import { Hono } from "hono"
import { z } from "zod"
import { findChainAccount } from "../chain-accounts.js"
import { namesFor, resolvePerson } from "../contracts/people.js"
import { refusalFrom } from "../contracts/refusals.js"
import {
	createSplit,
	getSplit,
	MAX_SPLIT_MEMBERS,
	newestFirst,
	settleSplit,
	splitsCreatedBy,
	splitsOwedBy,
	SPLIT_REFUSALS,
	type Split,
} from "../contracts/split.js"
import { env } from "../env.js"
import { coverPayment } from "../fund/spend.js"
import { FundUnavailable } from "../fund/types.js"
import { actionHash, consumeGrant, GRANT_MESSAGE } from "../grants.js"
import { meta, requireSession, type AppEnv } from "../middleware.js"

/**
 * Splits, on the deployed contract.
 *
 * Writing a tab down moves nothing, so creating one needs no redemption.
 * Paying your share does move money, straight to whoever wrote it down, so
 * settle covers the amount out of the fund first the way a payment does.
 */

export function splitRoutes() {
	const app = new Hono<AppEnv>()
	app.use("*", requireSession)

	async function decorate(splits: Split[], me: string) {
		const names = await namesFor(
			splits.flatMap((s) => [s.creator, ...s.shares.map((share) => share.member)]),
		)
		return splits.map((split) => {
			const mine = split.shares.find((share) => share.member === me) ?? null
			return {
				...split,
				creatorName: names[split.creator] ?? null,
				shares: split.shares.map((share) => ({
					...share,
					name: names[share.member] ?? null,
					you: share.member === me,
				})),
				yours: split.creator === me,
				/** Your own share, when you are on it and have not paid yet. */
				youOwe: mine && !mine.settled ? mine.amount : null,
				settled: Number(split.outstanding) <= 0,
			}
		})
	}

	/** Tabs you wrote down, and tabs you are named on. */
	app.get("/", async (c) => {
		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ wrote: [], owe: [], ready: false })

		try {
			const [wrote, owe] = await Promise.all([
				splitsCreatedBy(env.network, account.publicKey),
				splitsOwedBy(env.network, account.publicKey),
			])
			return c.json({
				ready: true,
				maxMembers: MAX_SPLIT_MEMBERS,
				wrote: await decorate(wrote, account.publicKey),
				/* Newest first, then capped. Anybody can name anybody on a
				   tab, so this list is not ours to trust the length of. */
				owe: await decorate(newestFirst(owe), account.publicKey),
			})
		} catch (error) {
			const said = refusalFrom(error, SPLIT_REFUSALS)
			if (said) return c.json({ ...said, wrote: [], owe: [], ready: false }, 503)
			throw error
		}
	})

	app.get("/:id", async (c) => {
		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such split." }, 404)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		try {
			const [split] = await decorate(
				[await getSplit(env.network, id)],
				account?.publicKey ?? "",
			)
			return c.json({ split })
		} catch (error) {
			const said = refusalFrom(error, SPLIT_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/** Writes the tab down. Nothing moves, but it is still PIN gated. */
	app.post("/", async (c) => {
		const body = z
			.object({
				grant: z.string().min(1).max(200),
				description: z.string().min(1).max(60),
				owed: z
					.array(
						z.object({
							who: z.string().min(1).max(120),
							amount: z.string().min(1).max(30),
						}),
					)
					.min(1)
					.max(MAX_SPLIT_MEMBERS),
			})
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Say what the tab is and who is on it." }, 400)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			const owed: { member: string; amount: string }[] = []
			for (const entry of body.data.owed) {
				const person = await resolvePerson(entry.who, env.network)
				owed.push({ member: person.address, amount: entry.amount })
			}

			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"split.create",
				actionHash("split.create", {
					members: owed.map((o) => o.member),
					total: owed
						.reduce((sum, o) => sum + Number(o.amount), 0)
						.toFixed(7),
				}),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			const hash = await createSplit(
				account,
				{ description: body.data.description, owed },
				meta(c),
			)
			return c.json({
				hash,
				wrote: await decorate(
					await splitsCreatedBy(env.network, account.publicKey),
					account.publicKey,
				),
			})
		} catch (error) {
			const said = refusalFrom(error, SPLIT_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	/**
	 * Paying your share.
	 *
	 * Checked here before the grant is burned: you have to be on the split,
	 * and your share has to be unpaid. The money goes to the creator, so the
	 * amount has to be in your balance first.
	 */
	app.post("/:id/settle", async (c) => {
		const body = z
			.object({ grant: z.string().min(1).max(200) })
			.safeParse(await c.req.json().catch(() => null))
		if (!body.success) return c.json({ error: "Confirm with your PIN first." }, 400)

		const id = Number(c.req.param("id"))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: "No such split." }, 404)

		const session = c.get("session")!
		const account = await findChainAccount(session.accountId, "stellar", env.network)
		if (!account) return c.json({ error: "Your Rinde address is not set up yet." }, 409)

		try {
			const split = await getSplit(env.network, id)
			const share = split.shares.find((s) => s.member === account.publicKey)
			if (!share) return c.json({ error: SPLIT_REFUSALS[6]! }, 403)
			if (share.settled) return c.json({ error: SPLIT_REFUSALS[7]! }, 400)

			const spent = await consumeGrant(
				body.data.grant,
				session.accountId,
				"split.settle",
				actionHash("split.settle", { split: id, amount: share.amount }),
			)
			if (!spent.ok) return c.json({ error: GRANT_MESSAGE[spent.reason] }, 403)

			let covered
			try {
				covered = await coverPayment(account, share.amount, meta(c))
			} catch (error) {
				if (error instanceof FundUnavailable) {
					return c.json({ error: "The venue could not be reached. Nothing moved." }, 503)
				}
				throw error
			}
			if (!covered.ok) {
				return c.json({ error: "That is more than you have.", short: covered.short }, 400)
			}

			const hash = await settleSplit(account, id, meta(c))
			const [after] = await decorate([await getSplit(env.network, id)], account.publicKey)
			return c.json({
				hash,
				redeemed: covered.redeemed,
				redeemHash: covered.hash,
				split: after,
			})
		} catch (error) {
			const said = refusalFrom(error, SPLIT_REFUSALS)
			if (said) return c.json(said, 400)
			throw error
		}
	})

	return app
}
