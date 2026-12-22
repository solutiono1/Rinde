-- Who else is named on a contract item.
--
-- The contracts index by the person who made the thing and nobody else:
-- `leash.of(owner)` and `pledge.of(owner)`. A spender therefore cannot find
-- the leash opened for them, and a witness cannot find the pledge they are
-- meant to call, which makes both features unusable from the other side.
--
-- This is an index, not a record. State is still read off the ledger every
-- time; all this says is which ids to go and ask about.

create table if not exists contract_parties (
	network text not null,
	kind text not null check (kind in ('leash', 'pledge')),
	item_id integer not null,
	party text not null,
	role text not null check (role in ('spender', 'witness', 'forfeit')),
	created_at timestamptz not null default now(),
	primary key (network, kind, item_id, party, role)
);

create index if not exists contract_parties_party
	on contract_parties (party, kind, network);
