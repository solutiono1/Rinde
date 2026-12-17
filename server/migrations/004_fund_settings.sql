-- Rinde, fourth migration: the two numbers the sweep runs on.
--
-- Step 5 shipped with a float of 2 XLM and a minimum of 1 XLM held back in
-- cash, and both of those were picked rather than derived. A picked number is
-- not wrong, but it is somebody's guess standing in for somebody else's
-- preference, and the person whose money it is should be the one who decides
-- how much of it stays liquid.
--
-- So the guesses become the defaults and the row becomes the setting. No row
-- means the defaults, which is why there is no backfill here: an account that
-- has never opened the setting behaves exactly as it did before.
--
-- Amounts, not balances. This table says how much cash to keep back, never how
-- much anybody has, so ARCHITECTURE.md section 5 still holds.

create table fund_settings (
	account_id     text          primary key references accounts (id) on delete cascade,

	-- Cash kept out of the fund for fees and the account's own reserve.
	-- Stellar needs an account to hold its base reserve or it cannot stay
	-- open, so this can be lowered but never to nothing.
	float_amount   numeric(20, 7) not null check (float_amount >= 1 and float_amount <= 1000),

	-- Below this, a deposit costs more in fees than it earns, so nothing moves.
	minimum_amount numeric(20, 7) not null check (minimum_amount > 0 and minimum_amount <= 1000),

	updated_at     timestamptz   not null default now()
);
