-- Rinde, second migration: the rest of what signing in needs.
--
-- SECURITY.md section 5 locks two paths in, email with a password and Google,
-- both converging on the session this service already issues. These tables are
-- what the second path and the safety rails around both of them need.

-- ------------------------------------------------------- Google identities
--
-- A person is an account. Google is one way to prove you are that account, so
-- it is a row beside the account rather than a column inside it. The same
-- shape takes Apple or anything else later without a migration.

create table oauth_identities (
	provider   text        not null,
	subject    text        not null,
	account_id text        not null references accounts (id) on delete cascade,
	email      text        not null,
	created_at timestamptz not null default now(),
	primary key (provider, subject)
);

create index oauth_identities_account_idx on oauth_identities (account_id);

-- ------------------------------------------------------------ OAuth states
--
-- One row per sign-in attempt, holding the state value and the PKCE verifier.
-- Both are stored hashed, both are single use, and both expire in minutes. A
-- callback carrying a state we never issued is somebody else's redirect, and
-- it is refused.

create table oauth_states (
	state_hash    text        primary key,
	code_verifier text        not null,
	redirect_to   text        not null default '/home',
	created_at    timestamptz not null default now(),
	expires_at    timestamptz not null,
	consumed_at   timestamptz
);

create index oauth_states_expires_idx on oauth_states (expires_at);

-- ------------------------------------------------- Email verification
--
-- The token lives in a link we email. We store its hash, the same way we do
-- for sessions: an attacker with this table cannot verify anybody's address.

create table email_verifications (
	token_hash  text        primary key,
	account_id  text        not null references accounts (id) on delete cascade,
	email       text        not null,
	created_at  timestamptz not null default now(),
	expires_at  timestamptz not null,
	consumed_at timestamptz
);

create index email_verifications_account_idx on email_verifications (account_id);

-- --------------------------------------------------------- Rate limiting
--
-- SECURITY.md section 5.6: sign-in and the money gate are the highest value
-- targets in a custodial system, so they get counted. A fixed window per
-- bucket, in the database rather than in memory, because the deployed shape is
-- many short-lived workers and an in-memory counter in that world counts
-- almost nothing.

create table rate_limits (
	bucket       text        not null,
	window_start timestamptz not null,
	count        integer     not null default 0,
	primary key (bucket, window_start)
);

create index rate_limits_window_idx on rate_limits (window_start);
