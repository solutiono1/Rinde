-- Rinde, fifth migration: money arriving, as a state machine rather than a log.
--
-- ARCHITECTURE.md section 4 is explicit that every leg of an arrival has to be
-- idempotent and resumable, and that a log line will not do: if liquidation
-- succeeds and the bridge call fails, the router has to retry the bridge
-- without liquidating twice. That requires one row per inbound transfer with a
-- state on it, which is this table.
--
-- It holds no balance. An arrival job says that a named amount was seen on a
-- named chain and how far along it is. What anybody has is still on chain, so
-- ARCHITECTURE.md section 5 still holds.

create table arrival_jobs (
	id             text          primary key,
	account_id     text          not null references accounts (id) on delete cascade,

	source_chain   text          not null,
	network        text          not null,

	-- How the source chain names this exact movement: a Stellar payment id, an
	-- EVM transaction hash and log index, a Solana signature. It is what makes
	-- the job idempotent, so a watcher that runs twice, or restarts in the
	-- middle, creates one job and not two.
	source_ref     text          not null,

	asset          text          not null,
	amount         numeric(30, 7) not null,

	state          text          not null,
	-- One sentence a person could read. Set on every move, so a stuck job says
	-- why it is stuck rather than leaving somebody to guess from the state.
	detail         text          not null default '',
	attempts       integer       not null default 0,

	-- What each leg produced, so a resumed job knows which legs are behind it.
	liquidate_ref  text,
	bridge_ref     text,
	credit_ref     text,
	invest_ref     text,

	seen_at        timestamptz   not null default now(),
	updated_at     timestamptz   not null default now(),
	-- Set when the job stops moving, for any reason. An open job is one with
	-- this null, which is the only question the router asks at speed.
	done_at        timestamptz
);

-- The idempotency key. Two watchers, a restart mid-batch, or a retried poll
-- all collide here rather than crediting twice.
create unique index arrival_jobs_source_key
	on arrival_jobs (source_chain, network, source_ref);

create index arrival_jobs_open on arrival_jobs (state) where done_at is null;
create index arrival_jobs_account on arrival_jobs (account_id, seen_at desc);

-- ------------------------------------------------------------- watch marks
--
-- How far a watcher has read on one address. Without it a watcher either
-- re-reads a chain's whole history every pass or misses what happened while
-- it was down, and both of those are how money goes missing.

create table watch_marks (
	account_id   text        not null references accounts (id) on delete cascade,
	chain        text        not null,
	network      text        not null,

	-- Whatever that chain uses to mean "after this": a Horizon paging token,
	-- a block number, a Solana signature. Opaque here on purpose.
	cursor       text        not null,
	checked_at   timestamptz not null default now(),

	primary key (account_id, chain, network)
);
