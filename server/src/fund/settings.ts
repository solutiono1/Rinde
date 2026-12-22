import { one, sql } from "../db.js"

/**
 * How much cash stays out of the fund, decided by the person it belongs to.
 *
 * Step 5 shipped two constants: keep 2 back, do not bother moving less than 1.
 * They were picked. They were not wrong, but nothing computed them, and a
 * number nobody can see or change is a guess wearing a uniform.
 *
 * So they are the defaults now and the rest is a preference. Somebody who pays
 * in cash often wants a bigger float; somebody who never touches it wants
 * almost none. Neither of them should have to read `sweep.ts` to find out why
 * two.
 *
 * The floor on the float is not a preference. Stellar will not let an account
 * hold less than its base reserve, so a float of nothing closes the account,
 * and the check is in the schema as well as here because a bad number this
 * side of the database should still be a bad number on the other side.
 */

export type FundSettings = {
	/** Cash kept back for fees and the account's own reserve. */
	float: number
	/** Below this a deposit costs more in fees than it earns. */
	minimum: number
	/** False when these are Rinde's numbers rather than the person's. */
	chosen: boolean
}

/** What step 5 ran on, and what an account that never opens this still gets. */
export const FUND_DEFAULTS = { float: 2, minimum: 1 } as const

export const FUND_LIMITS = {
	float: { min: 1, max: 1000 },
	minimum: { min: 0.0000001, max: 1000 },
} as const

type Row = { float_amount: string; minimum_amount: string }

export async function fundSettings(accountId: string): Promise<FundSettings> {
	const row = await one<Row>(
		"select float_amount, minimum_amount from fund_settings where account_id = $1",
		[accountId],
	)
	if (!row) return { ...FUND_DEFAULTS, chosen: false }
	return {
		float: Number(row.float_amount),
		minimum: Number(row.minimum_amount),
		chosen: true,
	}
}

export class BadFundSetting extends Error {}

/**
 * Writes both numbers, or neither.
 *
 * They are stored together because they only make sense together: a minimum
 * above the float means money piles up in cash and never moves, which is a
 * setting that silently switches the whole feature off.
 */
export async function setFundSettings(
	accountId: string,
	input: { float: number; minimum: number },
): Promise<FundSettings> {
	const float = Number(input.float)
	const minimum = Number(input.minimum)

	if (!Number.isFinite(float) || float < FUND_LIMITS.float.min || float > FUND_LIMITS.float.max) {
		throw new BadFundSetting(
			`Keep between ${FUND_LIMITS.float.min} and ${FUND_LIMITS.float.max} in cash. Stellar needs some of it to keep the account open.`,
		)
	}
	if (
		!Number.isFinite(minimum) ||
		minimum <= 0 ||
		minimum > FUND_LIMITS.minimum.max
	) {
		throw new BadFundSetting("The smallest amount to move has to be above zero.")
	}

	const rounded = { float: Number(float.toFixed(7)), minimum: Number(minimum.toFixed(7)) }

	await sql(
		`insert into fund_settings (account_id, float_amount, minimum_amount)
		 values ($1, $2, $3)
		 on conflict (account_id) do update
		 	set float_amount = excluded.float_amount,
		 	    minimum_amount = excluded.minimum_amount,
		 	    updated_at = now()`,
		[accountId, rounded.float, rounded.minimum],
	)
	return { ...rounded, chosen: true }
}

/** Back to Rinde's numbers, by forgetting the person's. */
export async function clearFundSettings(accountId: string): Promise<FundSettings> {
	await sql("delete from fund_settings where account_id = $1", [accountId])
	return { ...FUND_DEFAULTS, chosen: false }
}
