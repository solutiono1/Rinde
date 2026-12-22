#![no_std]

//! Pledge: locked funds against a goal.
//!
//! "Lock funds against a goal" (UX.md section 7). Money goes into this
//! contract, a witness says at the deadline whether you kept it, and if nobody
//! says anything the money goes where you said it would go when you made the
//! pledge.
//!
//! Three rules decide everything here:
//!
//! - **The lock is real.** Not even the owner can take the money back before
//!   the deadline. A pledge you can cancel the moment it gets hard is not a
//!   pledge.
//! - **The witness cannot be the owner**, and the place broken pledges go
//!   cannot be the owner either. Otherwise there is nothing at stake.
//! - **An unanswered pledge does not sit forever.** After the deadline plus a
//!   grace period, anyone at all can finish it, and the money goes to the
//!   forfeit address. That is the keeper call, and it is deliberately open to
//!   everybody so the outcome does not depend on Rinde still being here.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    String, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoSuchPledge = 1,
    /// An amount has to be a positive number of something.
    BadAmount = 2,
    /// The deadline is in the past.
    BadDeadline = 3,
    /// You cannot witness your own pledge.
    WitnessIsOwner = 4,
    /// Broken pledges cannot pay you back. Nothing would be at stake.
    ForfeitIsOwner = 5,
    /// It is already settled, one way or the other.
    AlreadySettled = 6,
    /// The deadline has not arrived. The lock is the point.
    TooEarly = 7,
    /// The witness still has time to answer.
    StillTheirCall = 8,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Status {
    /// Money is locked, the witness has not spoken.
    Pending = 0,
    /// The witness said you kept it. The money went back.
    Kept = 1,
    /// The witness said you did not. The money went to the forfeit address.
    Broken = 2,
    /// Nobody answered in time, so a keeper finished it.
    Slashed = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pledge {
    pub owner: Address,
    pub token: Address,
    pub amount: i128,
    pub goal: String,
    /// Who says at the deadline whether it was kept.
    pub witness: Address,
    /// Where the money goes if it was not.
    pub forfeit_to: Address,
    /// Unix seconds. Nothing can be resolved before this.
    pub deadline: u64,
    pub status: Status,
}

#[contracttype]
pub enum Key {
    Pledge(u32),
    Next,
    ByOwner(Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Created {
    #[topic]
    pub id: u32,
    #[topic]
    pub owner: Address,
    pub witness: Address,
    pub amount: i128,
    pub deadline: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Settled {
    #[topic]
    pub id: u32,
    #[topic]
    pub status: Status,
    /// Who the money went to.
    pub to: Address,
    pub amount: i128,
    /// Who finished it. The witness, or whoever made the keeper call.
    pub by: Address,
}

/// How long the witness has after the deadline before anyone can finish it.
///
/// Three days. Long enough that a witness who is asleep, travelling or simply
/// slow does not cost somebody their money, short enough that a pledge does
/// not become a place funds go to be forgotten.
pub const GRACE: u64 = 3 * 24 * 60 * 60;

#[contract]
pub struct RindePledge;

#[contractimpl]
impl RindePledge {
    /// Locks the money. From here it moves once, and not before the deadline.
    pub fn create(
        env: Env,
        owner: Address,
        token: Address,
        amount: i128,
        goal: String,
        witness: Address,
        forfeit_to: Address,
        deadline: u64,
    ) -> Result<u32, Error> {
        owner.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if deadline <= env.ledger().timestamp() {
            return Err(Error::BadDeadline);
        }
        if witness == owner {
            return Err(Error::WitnessIsOwner);
        }
        if forfeit_to == owner {
            return Err(Error::ForfeitIsOwner);
        }

        token::Client::new(&env, &token).transfer(
            &owner,
            &env.current_contract_address(),
            &amount,
        );

        let id: u32 = env.storage().instance().get(&Key::Next).unwrap_or(1);
        env.storage().instance().set(&Key::Next, &(id + 1));

        env.storage().persistent().set(
            &Key::Pledge(id),
            &Pledge {
                owner: owner.clone(),
                token,
                amount,
                goal,
                witness: witness.clone(),
                forfeit_to,
                deadline,
                status: Status::Pending,
            },
        );

        let mut mine = Self::of(env.clone(), owner.clone());
        mine.push_back(id);
        env.storage()
            .persistent()
            .set(&Key::ByOwner(owner.clone()), &mine);

        Created {
            id,
            owner,
            witness,
            amount,
            deadline,
        }
        .publish(&env);
        Ok(id)
    }

    /// The witness's call, from the deadline onwards.
    pub fn resolve(env: Env, id: u32, kept: bool) -> Result<Status, Error> {
        let mut pledge = Self::get(env.clone(), id)?;
        pledge.witness.require_auth();

        if pledge.status != Status::Pending {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() < pledge.deadline {
            return Err(Error::TooEarly);
        }

        let (status, to) = if kept {
            (Status::Kept, pledge.owner.clone())
        } else {
            (Status::Broken, pledge.forfeit_to.clone())
        };
        let witness = pledge.witness.clone();
        Self::settle(&env, id, &mut pledge, status, to, witness);
        Ok(status)
    }

    /// Anyone, once the witness has had their grace period and said nothing.
    ///
    /// Open to everybody on purpose. A pledge whose outcome depended on Rinde
    /// running a job would be a pledge that quietly stops working the day
    /// Rinde stops running jobs.
    pub fn slash(env: Env, id: u32, keeper: Address) -> Result<Status, Error> {
        keeper.require_auth();
        let mut pledge = Self::get(env.clone(), id)?;

        if pledge.status != Status::Pending {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() < pledge.deadline.saturating_add(GRACE) {
            return Err(Error::StillTheirCall);
        }

        let to = pledge.forfeit_to.clone();
        Self::settle(&env, id, &mut pledge, Status::Slashed, to, keeper);
        Ok(Status::Slashed)
    }

    pub fn get(env: Env, id: u32) -> Result<Pledge, Error> {
        env.storage()
            .persistent()
            .get(&Key::Pledge(id))
            .ok_or(Error::NoSuchPledge)
    }

    /// The ids of every pledge an address has made.
    pub fn of(env: Env, owner: Address) -> Vec<u32> {
        env.storage()
            .persistent()
            .get(&Key::ByOwner(owner))
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// When this stops being the witness's decision alone.
    pub fn open_to_keepers_at(env: Env, id: u32) -> Result<u64, Error> {
        Ok(Self::get(env, id)?.deadline.saturating_add(GRACE))
    }

    fn settle(
        env: &Env,
        id: u32,
        pledge: &mut Pledge,
        status: Status,
        to: Address,
        by: Address,
    ) {
        /* Status is written before the money moves, so a token that calls back
           into this contract finds a pledge that is already settled. */
        pledge.status = status;
        env.storage().persistent().set(&Key::Pledge(id), pledge);

        token::Client::new(env, &pledge.token).transfer(
            &env.current_contract_address(),
            &to,
            &pledge.amount,
        );

        Settled {
            id,
            status,
            to,
            amount: pledge.amount,
            by,
        }
        .publish(env);
    }
}

mod test;
