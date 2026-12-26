/*
 * What went into the venue and what came out.
 *
 * Blend folds interest into the share price rather than paying it out, so a
 * position's worth today says nothing about how much of it was earned. There
 * is no "pending" figure to read: the screen said "Earned since your last
 * move" and showed zero forever.
 *
 * Earned is worth minus what was put in, so what was put in has to be written
 * down. One row per settled movement, written only once the ledger has
 * accepted it, so nothing here counts money that never moved.
 */
create table fund_flows (
	id          uuid        primary key default gen_random_uuid(),
	account_id  text        not null references accounts (id) on delete cascade,
	network     text        not null,
	venue       text        not null,
	/* "in" is a deposit, "out" is a redemption. */
	direction   text        not null check (direction in ('in', 'out')),
	amount      numeric(30, 7) not null check (amount > 0),
	hash        text        not null,
	at          timestamptz not null default now()
);

create index fund_flows_account on fund_flows (account_id, network, venue);
create unique index fund_flows_hash on fund_flows (hash, direction);
