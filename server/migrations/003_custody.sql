-- Rinde, third migration: custody and the gate in front of it.
--
-- SECURITY.md section 2. Two things live here and they are deliberately
-- separate:
--
--   1. A reference to a key we do not hold. Never key material, wrapped or
--      otherwise, when the custodian is Turnkey (section 2.1 point 3).
--   2. The PIN, and the short lived grants it produces. Signing in gets you
--      into the app; this is what lets anything move (section 2.3).
--
-- A stolen session cookie alone must not be able to spend. That sentence is
-- what these tables are for.

-- --------------------------------------------------------- chain accounts
--
-- One row per account per chain. `custodian` says who holds the key, so a
-- deployment can be read at a glance and a testnet row can never be confused
-- with a mainnet one (section 2.5, first rule).

create table chain_accounts (
	account_id   text        not null references accounts (id) on delete cascade,
	chain        text        not null,
	network      text        not null,
	public_key   text        not null,
	custodian    text        not null,
	-- What the custodian calls this key. An id with Turnkey. With the local
	-- development custodian, the ciphertext, which is why that one refuses to
	-- run outside development.
	key_ref      text        not null,
	funded_at    timestamptz,
	created_at   timestamptz not null default now(),
	primary key (account_id, chain, network)
);

create unique index chain_accounts_public_key_key on chain_accounts (public_key);

-- ------------------------------------------------------------------- PINs
--
-- Argon2id, same as the password. The PIN itself is never stored and never
-- logged. `failed` and `locked_until` are the brake: a four to six digit
-- secret has a small space, so the only thing standing between it and a
-- patient attacker is a hard limit on tries.

create table account_pins (
	account_id   text        primary key references accounts (id) on delete cascade,
	pin_hash     text        not null,
	failed       integer     not null default 0,
	locked_until timestamptz,
	created_at   timestamptz not null default now(),
	updated_at   timestamptz not null default now()
);

-- ------------------------------------------------------ signing grants
--
-- What a pass through the PIN gate produces. It is deliberately narrow:
--
--   - single use, spent by the signing call,
--   - short lived, minutes not hours,
--   - bound to one action, by a hash of what that action is and what it
--     moves, so a grant for a two dollar payment cannot sign a two thousand
--     dollar one.
--
-- The token is hashed, like every other token in this schema.

create table signing_grants (
	token_hash  text        primary key,
	account_id  text        not null references accounts (id) on delete cascade,
	action      text        not null,
	action_hash text        not null,
	created_at  timestamptz not null default now(),
	expires_at  timestamptz not null,
	used_at     timestamptz
);

create index signing_grants_account_idx on signing_grants (account_id);

-- --------------------------------------------------------- signing log
--
-- Section 2.1 point 5: who asked for a signature and what kind, logged. Not
-- the payload, because the payload is the person's business, and not the
-- signature either. What this answers is "did something sign that nobody
-- asked for", which is the question that matters at three in the morning.

create table signing_log (
	id         text        primary key,
	account_id text        not null references accounts (id) on delete cascade,
	chain      text        not null,
	network    text        not null,
	action     text        not null,
	custodian  text        not null,
	outcome    text        not null,
	detail     text,
	ip         text,
	user_agent text,
	created_at timestamptz not null default now()
);

create index signing_log_account_idx on signing_log (account_id, created_at desc);
