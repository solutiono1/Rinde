-- Rinde, first migration: accounts, handles, sessions.
--
-- ARCHITECTURE.md section 5 says Postgres is a read cache and never the source
-- of truth for money. These three tables are the exception that proves it:
-- they hold identity, not balances. Nothing in here says how much anyone has.
--
-- SECURITY.md section 5 is what the sessions table has to satisfy: one session
-- we issue ourselves, revocable row by row, so "sign out everywhere" is a
-- single UPDATE rather than a hope that a JWT expires soon.

-- ---------------------------------------------------------------- accounts

create table accounts (
	id                text        primary key,
	email             text        not null,
	-- Null for an account that only ever signed in with Google. A password is
	-- one way in, not a requirement to exist.
	password_hash     text,
	name              text        not null default '',
	email_verified_at timestamptz,
	created_at        timestamptz not null default now(),
	updated_at        timestamptz not null default now()
);

-- Email is the login identity, so it is unique, and it is unique case
-- insensitively: Ada@x.com and ada@x.com are one person.
create unique index accounts_email_key on accounts (lower(email));

-- ----------------------------------------------------------------- handles
--
-- A handle is unique across the whole of Rinde and it is scarce. One row here
-- means the name is gone, whoever holds it and whether or not they still have
-- an account. That is the point: a name that has been somebody's payment
-- address must never silently become somebody else's.

create table handles (
	handle      text        primary key,
	account_id  text        references accounts (id) on delete set null,
	claimed_at  timestamptz not null default now(),
	released_at timestamptz
);

-- One handle per account, for now. Dropping this index is how we would ship
-- a second handle per account later.
create unique index handles_account_key
	on handles (account_id)
	where account_id is not null;

-- Names nobody may claim, because claiming one would let a person pose as us
-- or as part of the product. Seeded here rather than hard coded in the API so
-- the list can grow without a deploy.
create table reserved_handles (
	handle text primary key,
	reason text not null default ''
);

insert into reserved_handles (handle, reason) values
	('rinde', 'brand'),
	('rindeapp', 'brand'),
	('admin', 'impersonation'),
	('administrator', 'impersonation'),
	('support', 'impersonation'),
	('help', 'impersonation'),
	('helpdesk', 'impersonation'),
	('security', 'impersonation'),
	('billing', 'impersonation'),
	('payments', 'impersonation'),
	('official', 'impersonation'),
	('team', 'impersonation'),
	('staff', 'impersonation'),
	('root', 'system'),
	('system', 'system'),
	('null', 'system'),
	('undefined', 'system'),
	('stellar', 'partner'),
	('benji', 'partner'),
	('moonpay', 'partner'),
	('wallet', 'generic');

-- ---------------------------------------------------------------- sessions
--
-- The cookie carries a random token. We store only its SHA-256, so a dump of
-- this table does not hand anybody a live session. Rotation writes a new row
-- and points it back at the old one, which keeps a trail without keeping the
-- old token usable.

create table sessions (
	id           text        primary key,
	account_id   text        not null references accounts (id) on delete cascade,
	token_hash   text        not null unique,
	created_at   timestamptz not null default now(),
	last_seen_at timestamptz not null default now(),
	expires_at   timestamptz not null,
	rotated_from text        references sessions (id) on delete set null,
	revoked_at   timestamptz,
	user_agent   text,
	ip           text
);

-- "Sign out everywhere" reads this index.
create index sessions_account_idx on sessions (account_id);

-- The sweeper reads this one.
create index sessions_expires_idx on sessions (expires_at);
