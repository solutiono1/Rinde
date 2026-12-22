#![no_std]

//! Split: a group tab.
//!
//! "Create a split, each person settles their share" (UX.md section 5). One
//! person paid for dinner; this is the record of who owes them what, and the
//! one call each of those people makes to settle it.
//!
//! The contract never holds anybody's money. A settle moves it straight from
//! the person who owes to the person who paid, which means there is no pot
//! here to go wrong, nothing to withdraw, and no state where a split is half
//! collected and the money is stuck in the middle.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    String, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoSuchSplit = 1,
    /// A split with nobody in it is not a split.
    NoMembers = 2,
    /// A share has to be a positive number of something.
    BadShare = 3,
    /// The same person twice would make the tab lie.
    DuplicateMember = 4,
    /// The person who paid cannot owe themselves.
    MemberIsCreator = 5,
    /// That person is not on this tab.
    NotOnThisSplit = 6,
    /// Already settled. Nobody pays twice.
    AlreadySettled = 7,
    /// A tab that long would not fit on a screen, or in one transaction.
    TooManyMembers = 8,
}

/// What one person owes, as it goes in.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Owed {
    pub member: Address,
    pub amount: i128,
}

/// What one person owes, as it stands.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Share {
    pub member: Address,
    pub amount: i128,
    pub settled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Split {
    /// Who paid, and who every settle call pays back.
    pub creator: Address,
    pub token: Address,
    pub description: String,
    /// Everything owed to the creator on this tab, settled or not.
    pub total: i128,
    pub created_at: u64,
}

#[contracttype]
pub enum Key {
    Split(u32),
    Shares(u32),
    Next,
    /// Tabs this address started.
    Created(Address),
    /// Tabs this address is on.
    Owes(Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Created {
    #[topic]
    pub id: u32,
    #[topic]
    pub creator: Address,
    pub total: i128,
    pub members: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SharePaid {
    #[topic]
    pub id: u32,
    #[topic]
    pub member: Address,
    pub amount: i128,
    /// What is still owed on the tab after this.
    pub outstanding: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Closed {
    #[topic]
    pub id: u32,
    pub total: i128,
}

/// A dinner, not a payroll.
///
/// The cap is here because every member is read and written in one call, and a
/// list without a limit is a transaction that one day does not fit.
pub const MAX_MEMBERS: u32 = 32;

#[contract]
pub struct RindeSplit;

#[contractimpl]
impl RindeSplit {
    /// Writes the tab down. No money moves here.
    pub fn create(
        env: Env,
        creator: Address,
        token: Address,
        description: String,
        owed: Vec<Owed>,
    ) -> Result<u32, Error> {
        creator.require_auth();
        if owed.is_empty() {
            return Err(Error::NoMembers);
        }
        if owed.len() > MAX_MEMBERS {
            return Err(Error::TooManyMembers);
        }

        let mut shares: Vec<Share> = Vec::new(&env);
        let mut total: i128 = 0;
        for entry in owed.iter() {
            if entry.amount <= 0 {
                return Err(Error::BadShare);
            }
            if entry.member == creator {
                return Err(Error::MemberIsCreator);
            }
            for already in shares.iter() {
                if already.member == entry.member {
                    return Err(Error::DuplicateMember);
                }
            }
            total += entry.amount;
            shares.push_back(Share {
                member: entry.member,
                amount: entry.amount,
                settled: false,
            });
        }

        let id: u32 = env.storage().instance().get(&Key::Next).unwrap_or(1);
        env.storage().instance().set(&Key::Next, &(id + 1));

        env.storage().persistent().set(
            &Key::Split(id),
            &Split {
                creator: creator.clone(),
                token,
                description,
                total,
                created_at: env.ledger().timestamp(),
            },
        );
        env.storage().persistent().set(&Key::Shares(id), &shares);

        let mut started = Self::created_by(env.clone(), creator.clone());
        started.push_back(id);
        env.storage()
            .persistent()
            .set(&Key::Created(creator.clone()), &started);

        for share in shares.iter() {
            let mut theirs = Self::owed_by(env.clone(), share.member.clone());
            theirs.push_back(id);
            env.storage()
                .persistent()
                .set(&Key::Owes(share.member), &theirs);
        }

        let members = owed.len();
        Created {
            id,
            creator,
            total,
            members,
        }
        .publish(&env);
        Ok(id)
    }

    /// Pays one share, straight to the person who paid for everyone.
    pub fn settle(env: Env, id: u32, member: Address) -> Result<i128, Error> {
        member.require_auth();
        let split = Self::get(env.clone(), id)?;
        let shares: Vec<Share> = env
            .storage()
            .persistent()
            .get(&Key::Shares(id))
            .ok_or(Error::NoSuchSplit)?;

        let mut updated: Vec<Share> = Vec::new(&env);
        let mut paying: i128 = 0;
        let mut outstanding: i128 = 0;
        let mut found = false;

        for share in shares.iter() {
            if share.member == member {
                found = true;
                if share.settled {
                    return Err(Error::AlreadySettled);
                }
                paying = share.amount;
                updated.push_back(Share {
                    member: share.member,
                    amount: share.amount,
                    settled: true,
                });
            } else {
                if !share.settled {
                    outstanding += share.amount;
                }
                updated.push_back(share);
            }
        }
        if !found {
            return Err(Error::NotOnThisSplit);
        }

        /* Written before the transfer, so a token that calls back in finds
           this share already settled rather than open. */
        env.storage().persistent().set(&Key::Shares(id), &updated);

        token::Client::new(&env, &split.token).transfer(&member, &split.creator, &paying);

        SharePaid {
            id,
            member,
            amount: paying,
            outstanding,
        }
        .publish(&env);

        if outstanding == 0 {
            Closed {
                id,
                total: split.total,
            }
            .publish(&env);
        }
        Ok(outstanding)
    }

    pub fn get(env: Env, id: u32) -> Result<Split, Error> {
        env.storage()
            .persistent()
            .get(&Key::Split(id))
            .ok_or(Error::NoSuchSplit)
    }

    /// Who is on the tab, and who has paid.
    pub fn shares(env: Env, id: u32) -> Result<Vec<Share>, Error> {
        env.storage()
            .persistent()
            .get(&Key::Shares(id))
            .ok_or(Error::NoSuchSplit)
    }

    /// What is still owed on the tab.
    pub fn outstanding(env: Env, id: u32) -> Result<i128, Error> {
        let mut left: i128 = 0;
        for share in Self::shares(env, id)?.iter() {
            if !share.settled {
                left += share.amount;
            }
        }
        Ok(left)
    }

    /// Tabs this address started.
    pub fn created_by(env: Env, who: Address) -> Vec<u32> {
        env.storage()
            .persistent()
            .get(&Key::Created(who))
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// Tabs this address is on.
    pub fn owed_by(env: Env, who: Address) -> Vec<u32> {
        env.storage()
            .persistent()
            .get(&Key::Owes(who))
            .unwrap_or_else(|| Vec::new(&env))
    }
}

mod test;
