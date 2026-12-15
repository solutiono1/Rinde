#![no_std]

//! Leash: a capped, revocable spending allowance.
//!
//! "Give someone, or an agent, a spending allowance" (UX.md section 6). The
//! shape it takes on chain is the token's own allowance, with this contract as
//! the spender and the rules in front of it:
//!
//! - a cap, which is also the token allowance, so even a bug here cannot
//!   spend past it;
//! - an expiry, after which nothing more goes out;
//! - a label, so the row in the app says what the money was for;
//! - revoke, which sets the token allowance to zero in the same call.
//!
//! What this contract deliberately does not do is hold the money. The funds
//! stay in the owner's account the whole time, which is why revoking is
//! instant and why there is nothing here to drain.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    String, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoSuchLeash = 1,
    /// A cap has to be a positive number of something.
    BadCap = 2,
    /// The expiry is in the past, so the leash would be dead on arrival.
    BadExpiry = 3,
    /// Already revoked. Nothing more goes out on it.
    Revoked = 4,
    /// Its expiry has passed.
    Expired = 5,
    /// This spend would take it past its cap.
    OverCap = 6,
    /// An amount has to be a positive number of something.
    BadAmount = 7,
    /// The owner and the spender cannot be the same address.
    SpenderIsOwner = 8,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Leash {
    /// Whose money it is. It never leaves this account until a spend.
    pub owner: Address,
    /// Who may spend it. A person, or an agent holding a session key.
    pub spender: Address,
    pub token: Address,
    pub cap: i128,
    pub spent: i128,
    /// Unix seconds.
    pub expires_at: u64,
    /// What it is for, in the owner's words.
    pub label: String,
    pub revoked: bool,
}

#[contracttype]
pub enum Key {
    Leash(u32),
    /// The next id to hand out.
    Next,
    /// The leashes one address owns, newest last.
    ByOwner(Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Created {
    #[topic]
    pub id: u32,
    #[topic]
    pub owner: Address,
    pub spender: Address,
    pub cap: i128,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Spent {
    #[topic]
    pub id: u32,
    #[topic]
    pub spender: Address,
    pub to: Address,
    pub amount: i128,
    pub left: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RevokedEvent {
    #[topic]
    pub id: u32,
    #[topic]
    pub owner: Address,
    pub spent: i128,
}

/// Roughly how many ledgers a second of wall clock is worth.
///
/// Stellar closes a ledger about every five seconds. The token allowance is
/// measured in ledgers and a leash is measured in seconds, so one of the two
/// has to be converted and the conversion is an estimate. It is used only to
/// decide when the token allowance lapses on its own; this contract's own
/// expiry check is on the clock and is the one that decides.
const SECONDS_PER_LEDGER: u64 = 5;

#[contract]
pub struct RindeLeash;

#[contractimpl]
impl RindeLeash {
    /// Opens a leash, and sets the token allowance that backs it.
    pub fn create(
        env: Env,
        owner: Address,
        spender: Address,
        token: Address,
        cap: i128,
        expires_at: u64,
        label: String,
    ) -> Result<u32, Error> {
        owner.require_auth();
        if cap <= 0 {
            return Err(Error::BadCap);
        }
        if expires_at <= env.ledger().timestamp() {
            return Err(Error::BadExpiry);
        }
        if spender == owner {
            return Err(Error::SpenderIsOwner);
        }

        /* The allowance is the cap, held by this contract. Two locks on the
           same number: this contract refuses to go past it, and so does the
           token even if this contract is wrong. */
        token::Client::new(&env, &token).approve(
            &owner,
            &env.current_contract_address(),
            &cap,
            &Self::expiry_ledger(&env, expires_at),
        );

        let id: u32 = env.storage().instance().get(&Key::Next).unwrap_or(1);
        env.storage().instance().set(&Key::Next, &(id + 1));

        let leash = Leash {
            owner: owner.clone(),
            spender: spender.clone(),
            token,
            cap,
            spent: 0,
            expires_at,
            label,
            revoked: false,
        };
        env.storage().persistent().set(&Key::Leash(id), &leash);

        let mut mine = Self::of(env.clone(), owner.clone());
        mine.push_back(id);
        env.storage()
            .persistent()
            .set(&Key::ByOwner(owner.clone()), &mine);

        Created {
            id,
            owner,
            spender,
            cap,
            expires_at,
        }
        .publish(&env);
        Ok(id)
    }

    /// Spends against a leash. Only the spender can, and only up to the cap.
    pub fn spend(env: Env, id: u32, to: Address, amount: i128) -> Result<i128, Error> {
        let mut leash: Leash = env
            .storage()
            .persistent()
            .get(&Key::Leash(id))
            .ok_or(Error::NoSuchLeash)?;

        leash.spender.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if leash.revoked {
            return Err(Error::Revoked);
        }
        if env.ledger().timestamp() > leash.expires_at {
            return Err(Error::Expired);
        }
        if leash.spent + amount > leash.cap {
            return Err(Error::OverCap);
        }

        /* Written before the transfer, so a token that re-enters this contract
           cannot be told the leash is emptier than it is. */
        leash.spent += amount;
        env.storage().persistent().set(&Key::Leash(id), &leash);

        token::Client::new(&env, &leash.token).transfer_from(
            &env.current_contract_address(),
            &leash.owner,
            &to,
            &amount,
        );

        let left = leash.cap - leash.spent;
        Spent {
            id,
            spender: leash.spender,
            to,
            amount,
            left,
        }
        .publish(&env);
        Ok(left)
    }

    /// Ends it now. The token allowance goes to zero in the same call.
    pub fn revoke(env: Env, id: u32) -> Result<(), Error> {
        let mut leash: Leash = env
            .storage()
            .persistent()
            .get(&Key::Leash(id))
            .ok_or(Error::NoSuchLeash)?;
        leash.owner.require_auth();
        if leash.revoked {
            return Err(Error::Revoked);
        }

        leash.revoked = true;
        env.storage().persistent().set(&Key::Leash(id), &leash);

        token::Client::new(&env, &leash.token).approve(
            &leash.owner,
            &env.current_contract_address(),
            &0,
            &0,
        );

        RevokedEvent {
            id,
            owner: leash.owner,
            spent: leash.spent,
        }
        .publish(&env);
        Ok(())
    }

    /// One leash.
    pub fn get(env: Env, id: u32) -> Result<Leash, Error> {
        env.storage()
            .persistent()
            .get(&Key::Leash(id))
            .ok_or(Error::NoSuchLeash)
    }

    /// The ids of every leash an address has opened.
    pub fn of(env: Env, owner: Address) -> Vec<u32> {
        env.storage()
            .persistent()
            .get(&Key::ByOwner(owner))
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// What is left on a leash, which is zero once it is revoked or expired.
    pub fn left(env: Env, id: u32) -> Result<i128, Error> {
        let leash = Self::get(env.clone(), id)?;
        if leash.revoked || env.ledger().timestamp() > leash.expires_at {
            return Ok(0);
        }
        Ok(leash.cap - leash.spent)
    }

    fn expiry_ledger(env: &Env, expires_at: u64) -> u32 {
        let now = env.ledger().timestamp();
        let seconds = expires_at.saturating_sub(now);
        let ledgers = (seconds / SECONDS_PER_LEDGER).min(u32::MAX as u64) as u32;
        let ceiling = env.storage().max_ttl();
        env.ledger().sequence().saturating_add(ledgers.min(ceiling))
    }
}

mod test;
