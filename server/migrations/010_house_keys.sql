-- Rinde, tenth migration: the key that pays for gas on somebody else's chain.
--
-- A door on Base or Ethereum holds USDC and nothing else. Burning that USDC
-- so it can cross to Stellar is a transaction, and a transaction costs native
-- currency the door does not have. Somebody has to pay, and the person whose
-- money it is should not have to hold ETH to be paid in dollars.
--
-- So Rinde pays. One key per chain per network, topped up by whoever runs the
-- deployment, which sends the door exactly enough gas for the two calls the
-- corridor needs and no more. The door spends it immediately, so nothing of
-- value sits on an address a person never sees.
--
-- Why a table and not an environment variable holding a private key: because
-- then there would be a private key in an environment variable. This goes
-- through the same custodian as every other key, so the custody story has one
-- answer and not two. SECURITY.md section 2.5's rule still holds: testnet and
-- mainnet are different rows and can never be the same key.
--
-- This is a hot key by design. It holds gas money, it signs without a PIN,
-- and it can never move a person's funds, because it is not on any door. The
-- worst a stolen house key can do is spend the gas float.

create table house_keys (
	chain        text        not null,
	network      text        not null,
	-- The address to top up. Safe to show, and the one thing an operator needs.
	public_key   text        not null,
	custodian    text        not null,
	key_ref      text        not null,
	created_at   timestamptz not null default now(),
	primary key (chain, network)
);

create unique index house_keys_public_key_key on house_keys (public_key);
