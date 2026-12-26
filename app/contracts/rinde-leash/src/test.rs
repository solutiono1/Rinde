#![cfg(test)]

//! Each test is named after what it stops happening.

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, Address, Env, String,
};

const NOW: u64 = 1_765_000_000;
const HOUR: u64 = 3_600;

struct Fixture {
    env: Env,
    leash: RindeLeashClient<'static>,
    token: Address,
    owner: Address,
    agent: Address,
    shop: Address,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let issuer = Address::generate(&env);
    let asset = env.register_stellar_asset_contract_v2(issuer);
    let token = asset.address();

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let shop = Address::generate(&env);
    token::StellarAssetClient::new(&env, &token).mint(&owner, &1_000);

    let leash = RindeLeashClient::new(&env, &env.register(RindeLeash, ()));
    Fixture {
        env,
        leash,
        token,
        owner,
        agent,
        shop,
    }
}

fn label(env: &Env) -> String {
    String::from_str(env, "Groceries")
}

fn open(f: &Fixture, cap: i128, expires_at: u64) -> u32 {
    f.leash.create(
        &f.owner,
        &f.agent,
        &f.token,
        &cap,
        &expires_at,
        &label(&f.env),
    )
}

fn balance(f: &Fixture, who: &Address) -> i128 {
    token::Client::new(&f.env, &f.token).balance(who)
}

#[test]
fn a_leash_spends_the_owners_money_without_holding_it() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);

    /* The money never moves to the contract. It sits with the owner until the
       moment it is spent. */
    assert_eq!(balance(&f, &f.leash.address), 0);
    assert_eq!(balance(&f, &f.owner), 1_000);

    assert_eq!(f.leash.spend(&id, &f.shop, &40), 60);
    assert_eq!(balance(&f, &f.shop), 40);
    assert_eq!(balance(&f, &f.owner), 960);
    assert_eq!(balance(&f, &f.leash.address), 0);
}

#[test]
fn the_cap_is_a_cap() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    f.leash.spend(&id, &f.shop, &90);

    assert_eq!(f.leash.try_spend(&id, &f.shop, &20), Err(Ok(Error::OverCap)));
    assert_eq!(balance(&f, &f.shop), 90);
}

#[test]
fn the_token_refuses_too_even_if_this_contract_did_not() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    f.leash.spend(&id, &f.shop, &100);

    /* The allowance this contract set is spent, so the token itself would now
       refuse the next transfer. Two locks on the same number. */
    let allowance =
        token::Client::new(&f.env, &f.token).allowance(&f.owner, &f.leash.address);
    assert_eq!(allowance, 0);
}

#[test]
fn nothing_goes_out_after_the_expiry() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    f.env.ledger().set_timestamp(NOW + HOUR + 1);

    assert_eq!(f.leash.try_spend(&id, &f.shop, &10), Err(Ok(Error::Expired)));
    assert_eq!(f.leash.left(&id), 0);
}

#[test]
fn revoking_stops_it_at_once() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    f.leash.spend(&id, &f.shop, &10);
    f.leash.revoke(&id);

    assert_eq!(f.leash.try_spend(&id, &f.shop, &1), Err(Ok(Error::Revoked)));
    assert_eq!(f.leash.left(&id), 0);
    assert_eq!(
        token::Client::new(&f.env, &f.token).allowance(&f.owner, &f.leash.address),
        0
    );
}

#[test]
fn revoking_twice_is_refused_rather_than_silently_fine() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    f.leash.revoke(&id);
    assert_eq!(f.leash.try_revoke(&id), Err(Ok(Error::Revoked)));
}

#[test]
fn a_leash_that_is_already_dead_cannot_be_opened() {
    let f = setup();
    assert_eq!(
        f.leash.try_create(
            &f.owner,
            &f.agent,
            &f.token,
            &100,
            &(NOW - 1),
            &label(&f.env)
        ),
        Err(Ok(Error::BadExpiry))
    );
}

#[test]
fn a_cap_of_nothing_is_refused() {
    let f = setup();
    for cap in [0_i128, -5] {
        assert_eq!(
            f.leash.try_create(
                &f.owner,
                &f.agent,
                &f.token,
                &cap,
                &(NOW + HOUR),
                &label(&f.env)
            ),
            Err(Ok(Error::BadCap))
        );
    }
}

#[test]
fn a_spend_of_nothing_is_refused() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    assert_eq!(f.leash.try_spend(&id, &f.shop, &0), Err(Ok(Error::BadAmount)));
    assert_eq!(
        f.leash.try_spend(&id, &f.shop, &-10),
        Err(Ok(Error::BadAmount))
    );
}

#[test]
fn giving_yourself_an_allowance_is_refused() {
    let f = setup();
    assert_eq!(
        f.leash.try_create(
            &f.owner,
            &f.owner,
            &f.token,
            &100,
            &(NOW + HOUR),
            &label(&f.env)
        ),
        Err(Ok(Error::SpenderIsOwner))
    );
}

#[test]
fn a_leash_that_does_not_exist_answers_rather_than_panics() {
    let f = setup();
    assert!(matches!(f.leash.try_get(&404), Err(Ok(Error::NoSuchLeash))));
    assert_eq!(
        f.leash.try_spend(&404, &f.shop, &1),
        Err(Ok(Error::NoSuchLeash))
    );
}

#[test]
fn an_owner_can_see_every_leash_they_opened() {
    let f = setup();
    let first = open(&f, 100, NOW + HOUR);
    let second = open(&f, 20, NOW + HOUR);

    let mine = f.leash.of(&f.owner);
    assert_eq!(mine.len(), 2);
    assert_eq!(mine.get(0).unwrap(), first);
    assert_eq!(mine.get(1).unwrap(), second);
    assert_eq!(f.leash.of(&f.agent).len(), 0);
}

#[test]
fn what_is_left_is_the_cap_minus_what_went_out() {
    let f = setup();
    let id = open(&f, 100, NOW + HOUR);
    assert_eq!(f.leash.left(&id), 100);
    f.leash.spend(&id, &f.shop, &30);
    assert_eq!(f.leash.left(&id), 70);
    assert_eq!(f.leash.get(&id).spent, 30);
}

/// A second spender, so two leashes can be told apart.
fn open_for(f: &Fixture, spender: &Address, cap: i128, expires_at: u64) -> u32 {
    f.leash.create(
        &f.owner,
        spender,
        &f.token,
        &cap,
        &expires_at,
        &label(&f.env),
    )
}

#[test]
fn a_second_leash_does_not_overwrite_the_first() {
    /* The token keeps one allowance per owner and spender, and this
       contract is the spender for every leash. Setting it to one leash's
       cap meant opening a second quietly shrank the first. */
    let f = setup();
    open(&f, 100, NOW + HOUR);
    let other = Address::generate(&f.env);
    open_for(&f, &other, 50, NOW + HOUR);

    assert_eq!(f.leash.owed(&f.owner, &f.token), 150);
    assert_eq!(
        token::Client::new(&f.env, &f.token).allowance(&f.owner, &f.leash.address),
        150
    );
}

#[test]
fn revoking_one_leash_leaves_the_others_spendable() {
    /* Revoke used to set the allowance to zero, which cut off every other
       spender the owner trusted, without telling any of them. */
    let f = setup();
    let first = open(&f, 100, NOW + HOUR);
    let other = Address::generate(&f.env);
    let second = open_for(&f, &other, 50, NOW + HOUR);

    f.leash.revoke(&first);

    assert_eq!(f.leash.owed(&f.owner, &f.token), 50);
    f.leash.spend(&second, &f.shop, &50);
    assert_eq!(balance(&f, &f.shop), 50);
}

#[test]
fn revoking_gives_back_only_what_was_never_spent() {
    /* Taking the whole cap back out would re-grant allowance the token had
       already decremented, handing the remaining leashes more room than
       their owner ever agreed to. */
    let f = setup();
    let first = open(&f, 100, NOW + HOUR);
    let other = Address::generate(&f.env);
    open_for(&f, &other, 50, NOW + HOUR);

    f.leash.spend(&first, &f.shop, &30);
    assert_eq!(f.leash.owed(&f.owner, &f.token), 120);

    f.leash.revoke(&first);
    /* 150 granted, 30 spent, 70 unspent on the revoked one: 50 left. */
    assert_eq!(f.leash.owed(&f.owner, &f.token), 50);
    assert_eq!(
        token::Client::new(&f.env, &f.token).allowance(&f.owner, &f.leash.address),
        50
    );
}
