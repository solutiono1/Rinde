#![no_std]

//! The productive balance, on testnet.
//!
//! # What this is, and what it is not
//!
//! Rinde's idle balance is meant to sit in BENJI, Franklin Templeton's
//! tokenized money market fund on Stellar. BENJI is real, and it is checked:
//! issuer `GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5`,
//! confirmed in Franklin Templeton's own `stellar.toml`, one token to one
//! share of the fund.
//!
//! That issuer has `auth_required`, `auth_revocable` and `auth_clawback`
//! set. Nobody holds BENJI unless Franklin Templeton authorizes their
//! trustline, and their own listing says to use the Benji app to buy and
//! sell. It exists on Stellar mainnet and nowhere else: the same public key
//! on testnet is an empty account with no home domain and no asset.
//!
//! So BENJI cannot be integrated on testnet, by us or by anybody. This
//! contract is what takes its place there: the same mechanics, with none of
//! the substance.
//!
//! - One share is worth one unit of the deposit token, always. The share
//!   price never moves. That is how a stable NAV money market fund works and
//!   how BENJI works.
//! - Yield arrives as more shares, accruing by the second.
//! - The yield is paid out of a pot the admin topped up. There are no
//!   Treasury bills behind it. It is a number going up.
//!
//! Nothing here is a security, a fund, or a promise. On mainnet this contract
//! is replaced by the real thing, and the shape of the calls is the same so
//! that replacement is a swap rather than a rewrite.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// An amount has to be a positive number of something.
    BadAmount = 1,
    /// You do not hold that many shares.
    NotEnoughShares = 2,
    /// The pot cannot cover this redemption right now.
    PotTooSmall = 3,
    /// A rate that high is not a money market fund, it is a story.
    BadRate = 4,
    /// The spread cannot be larger than the yield it comes out of.
    SpreadTooLarge = 5,
    /// Somebody already holds shares, so the rate is no longer the admin's
    /// to change.
    RatesLocked = 6,
}

#[contracttype]
pub enum Key {
    Admin,
    Token,
    /// What the fund earns before Rinde's cut, in basis points a year.
    GrossBps,
    /// Rinde's cut of that, in basis points a year.
    SpreadBps,
    /// Shares held, before anything accrued since `Since`.
    Shares(Address),
    /// When this holder's shares were last brought up to date.
    Since(Address),
    /// Every share in issue, so the pot can be checked against it.
    Issued,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deposited {
    #[topic]
    pub who: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Redeemed {
    #[topic]
    pub who: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Accrued {
    #[topic]
    pub who: Address,
    pub shares: i128,
    pub seconds: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RatesSet {
    pub gross_bps: u32,
    pub spread_bps: u32,
}

/// What somebody holds, and what it is earning.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Position {
    /// Shares, including everything accrued up to now.
    pub shares: i128,
    /// What has accrued since the last time the shares were written down.
    pub pending: i128,
    /// The rate the holder actually gets, after Rinde's cut.
    pub net_bps: u32,
    /// When the shares were last written down.
    pub since: u64,
}

const SECONDS_PER_YEAR: i128 = 31_536_000;

/// Ten percent a year. A money market fund that claims more is not one.
const MAX_BPS: u32 = 1_000;

#[contract]
pub struct RindeFund;

#[contractimpl]
impl RindeFund {
    pub fn __constructor(
        env: Env,
        admin: Address,
        token: Address,
        gross_bps: u32,
        spread_bps: u32,
    ) -> Result<(), Error> {
        admin.require_auth();
        if gross_bps > MAX_BPS {
            return Err(Error::BadRate);
        }
        if spread_bps > gross_bps {
            return Err(Error::SpreadTooLarge);
        }
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage().instance().set(&Key::Token, &token);
        env.storage().instance().set(&Key::GrossBps, &gross_bps);
        env.storage().instance().set(&Key::SpreadBps, &spread_bps);
        env.storage().instance().set(&Key::Issued, &0_i128);
        RatesSet {
            gross_bps,
            spread_bps,
        }
        .publish(&env);
        Ok(())
    }

    /// Puts money in. One unit in, one share out.
    pub fn deposit(env: Env, who: Address, amount: i128) -> Result<i128, Error> {
        who.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }

        let settled = Self::settle(&env, &who);
        token::Client::new(&env, &Self::token_of(&env)).transfer(
            &who,
            &env.current_contract_address(),
            &amount,
        );

        let shares = settled + amount;
        Self::write(&env, &who, shares);
        Self::add_issued(&env, amount);

        Deposited { who, amount, shares }.publish(&env);
        Ok(shares)
    }

    /// Takes money out. Exactly what was asked for, and not a unit more.
    ///
    /// This is the call the spend path makes. A payment redeems only what it
    /// needs, so the rest of the balance never stops earning, which is the
    /// whole point of the productive balance.
    pub fn redeem(env: Env, who: Address, amount: i128) -> Result<i128, Error> {
        who.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }

        let settled = Self::settle(&env, &who);
        if settled < amount {
            return Err(Error::NotEnoughShares);
        }

        let client = token::Client::new(&env, &Self::token_of(&env));
        if client.balance(&env.current_contract_address()) < amount {
            /* A fund that cannot meet a redemption says so rather than paying
               out somebody else's shares. On testnet this means the admin has
               not topped the pot up. */
            return Err(Error::PotTooSmall);
        }

        let shares = settled - amount;
        Self::write(&env, &who, shares);
        Self::add_issued(&env, -amount);

        client.transfer(&env.current_contract_address(), &who, &amount);

        Redeemed { who, amount, shares }.publish(&env);
        Ok(shares)
    }

    /// What somebody holds right now, accrual included. Reads nothing into storage.
    pub fn position(env: Env, who: Address) -> Position {
        let shares: i128 = env
            .storage()
            .persistent()
            .get(&Key::Shares(who.clone()))
            .unwrap_or(0);
        let since: u64 = env
            .storage()
            .persistent()
            .get(&Key::Since(who.clone()))
            .unwrap_or_else(|| env.ledger().timestamp());
        let pending = Self::accrual(&env, shares, since);

        Position {
            shares: shares + pending,
            pending,
            net_bps: Self::net_of(&env),
            since,
        }
    }

    /// Tops up the pot the yield is paid out of.
    ///
    /// On testnet this is where the yield actually comes from, and saying so
    /// here is the point. A real fund earns it.
    pub fn top_up(env: Env, amount: i128) -> Result<i128, Error> {
        let admin = Self::admin_of(&env);
        admin.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        let client = token::Client::new(&env, &Self::token_of(&env));
        client.transfer(&admin, &env.current_contract_address(), &amount);
        Ok(client.balance(&env.current_contract_address()))
    }

    pub fn set_rates(env: Env, gross_bps: u32, spread_bps: u32) -> Result<(), Error> {
        Self::admin_of(&env).require_auth();
        /* Accrual is worked out from the holder's `since` at whatever rate
           is current, so changing the rate changes what every holder earned
           for time that has already passed. Settling them all first is the
           real answer and it needs an accumulator this contract does not
           have. Until it does, the rate is set once, before anybody holds
           anything, and after that it is not the admin's to move. */
        if Self::issued(env.clone()) > 0 {
            return Err(Error::RatesLocked);
        }
        if gross_bps > MAX_BPS {
            return Err(Error::BadRate);
        }
        if spread_bps > gross_bps {
            return Err(Error::SpreadTooLarge);
        }
        env.storage().instance().set(&Key::GrossBps, &gross_bps);
        env.storage().instance().set(&Key::SpreadBps, &spread_bps);
        RatesSet {
            gross_bps,
            spread_bps,
        }
        .publish(&env);
        Ok(())
    }

    /// What the fund earns before Rinde's cut.
    pub fn gross_bps(env: Env) -> u32 {
        env.storage().instance().get(&Key::GrossBps).unwrap_or(0)
    }

    /// Rinde's cut, in basis points a year. On the screen, and not buried.
    pub fn spread_bps(env: Env) -> u32 {
        env.storage().instance().get(&Key::SpreadBps).unwrap_or(0)
    }

    /// What a holder actually earns.
    pub fn net_bps(env: Env) -> u32 {
        Self::net_of(&env)
    }

    /// Every share in issue. The pot should cover it.
    pub fn issued(env: Env) -> i128 {
        env.storage().instance().get(&Key::Issued).unwrap_or(0)
    }

    /// What the pot holds. Less than `issued` means the fund is short.
    pub fn pot(env: Env) -> i128 {
        token::Client::new(&env, &Self::token_of(&env)).balance(&env.current_contract_address())
    }

    /// The token the fund takes in and pays out.
    pub fn token(env: Env) -> Address {
        Self::token_of(&env)
    }

    /// Who tops the pot up and sets the rates.
    pub fn admin(env: Env) -> Address {
        Self::admin_of(&env)
    }
}

impl RindeFund {
    fn token_of(env: &Env) -> Address {
        env.storage()
            .instance()
            .get(&Key::Token)
            .expect("no token set")
    }

    fn admin_of(env: &Env) -> Address {
        env.storage()
            .instance()
            .get(&Key::Admin)
            .expect("no admin set")
    }

    fn net_of(env: &Env) -> u32 {
        let gross: u32 = env.storage().instance().get(&Key::GrossBps).unwrap_or(0);
        let spread: u32 = env.storage().instance().get(&Key::SpreadBps).unwrap_or(0);
        gross.saturating_sub(spread)
    }

    /// Simple interest on the seconds that have passed, rounded down.
    ///
    /// Rounded down on purpose: the fund never credits a share it has not
    /// got, and the arithmetic cannot drift upwards over many small calls.
    fn accrual(env: &Env, shares: i128, since: u64) -> i128 {
        if shares <= 0 {
            return 0;
        }
        let now = env.ledger().timestamp();
        if now <= since {
            return 0;
        }
        let seconds = (now - since) as i128;
        let bps = Self::net_of(env) as i128;
        shares * bps * seconds / (10_000 * SECONDS_PER_YEAR)
    }

    /// Brings a holder's shares up to date and returns the new number.
    fn settle(env: &Env, who: &Address) -> i128 {
        let shares: i128 = env
            .storage()
            .persistent()
            .get(&Key::Shares(who.clone()))
            .unwrap_or(0);
        let since: u64 = env
            .storage()
            .persistent()
            .get(&Key::Since(who.clone()))
            .unwrap_or_else(|| env.ledger().timestamp());
        let pending = Self::accrual(env, shares, since);

        if pending > 0 {
            Self::add_issued(env, pending);
            Accrued {
                who: who.clone(),
                shares: pending,
                seconds: env.ledger().timestamp() - since,
            }
            .publish(env);
        }
        let brought_up = shares + pending;
        Self::write(env, who, brought_up);
        brought_up
    }

    fn write(env: &Env, who: &Address, shares: i128) {
        env.storage()
            .persistent()
            .set(&Key::Shares(who.clone()), &shares);
        env.storage()
            .persistent()
            .set(&Key::Since(who.clone()), &env.ledger().timestamp());
    }

    fn add_issued(env: &Env, delta: i128) {
        let issued: i128 = env.storage().instance().get(&Key::Issued).unwrap_or(0);
        env.storage().instance().set(&Key::Issued, &(issued + delta));
    }
}

mod test;
