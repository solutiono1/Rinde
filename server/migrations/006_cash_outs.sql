-- Money leaving, through a licensed partner.
--
-- Same discipline as arrival_jobs and for the same reason: an offramp is a
-- multi-leg move across two systems, and a leg that half happened has to be
-- resumable without replaying the leg before it.
--
-- The legs are: a row is created with an amount, the person completes
-- MoonPay's widget, MoonPay names a deposit address and a memo, Rinde sends
-- the XLM there under the PIN, MoonPay pays out. Each of those is a state,
-- and each move checks the state it came from.

create table if not exists cash_outs (
	id text primary key,
	account_id text not null references accounts(id) on delete cascade,
	network text not null,

	-- What is being sold, and for what.
	asset text not null default 'XLM',
	amount numeric(20, 7) not null check (amount > 0),
	fiat text not null,

	-- MoonPay's side. Null until they tell us.
	moonpay_id text,
	deposit_address text,
	deposit_memo text,
	payout_amount numeric(20, 2),

	state text not null,
	detail text not null default '',
	attempts integer not null default 0,

	-- Rinde's side.
	deposit_hash text,
	redeem_hash text,

	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	done_at timestamptz
);

create index if not exists cash_outs_account_idx
	on cash_outs (account_id, created_at desc);

-- MoonPay's transaction id names one sale and never another. A webhook that
-- arrives twice, or a redirect the person reloads, must not become a second
-- cash out. Partial, because the id is null until they issue it.
create unique index if not exists cash_outs_moonpay_key
	on cash_outs (moonpay_id) where moonpay_id is not null;
