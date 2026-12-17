-- Consent, mail preferences and deletion.
--
-- Three separate things that the law treats as one subject: what somebody
-- agreed to and when, whether they want mail that is not about their own
-- account, and the right to be gone.

alter table accounts add column if not exists terms_accepted_at timestamptz;
alter table accounts add column if not exists terms_version text;
alter table accounts add column if not exists age_confirmed_at timestamptz;

-- Mail that is not about your own account is off unless you turn it on, and
-- the token is what a one-click unsubscribe link carries. Only its hash is
-- kept, the same as sessions and verification links.
create table if not exists email_preferences (
	account_id text primary key references accounts (id) on delete cascade,
	news boolean not null default false,
	unsubscribe_token_hash text not null,
	updated_at timestamptz not null default now()
);

create index if not exists email_preferences_token
	on email_preferences (unsubscribe_token_hash);

-- What was deleted, and when. The account row is gone; this keeps the fact
-- that a request was made and honoured, which is what an audit asks for and
-- the least that can answer it.
create table if not exists deletion_requests (
	id text primary key,
	account_ref text not null,
	asked_at timestamptz not null default now(),
	done_at timestamptz,
	outcome text not null default 'asked',
	detail text not null default ''
);
