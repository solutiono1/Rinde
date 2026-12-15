#![cfg(test)]

//! Each test is named after what it stops happening.

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, Address, Env, String,
};

const NOW: u64 = 1_765_000_000;
const WEEK: u64 = 7 * 24 * 60 * 60;

struct Fixture {
    env: Env,
    pledge: RindePledgeClient<'static>,
    token: Address,
    owner: Address,
    witness: Address,
    charity: Address,
    stranger: Address,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let issuer = Address::generate(&env);
    let asset = env.register_stellar_asset_contract_v2(issuer);
    let token = asset.address();

    let owner = Address::generate(&env);
    token::StellarAssetClient::new(&env, &token).mint(&owner, &1_000);

    Fixture {
        pledge: RindePledgeClient::new(&env, &env.register(RindePledge, ())),
        token,
        owner,
        witness: Address::generate(&env),
        charity: Address::generate(&env),
        stranger: Address::generate(&env),
        env,
    }
}

fn make(f: &Fixture, amount: i128) -> u32 {
    f.pledge.create(
        &f.owner,
        &f.token,
        &amount,
        &String::from_str(&f.env, "Run the half marathon"),
        &f.witness,
        &f.charity,
        &(NOW + WEEK),
    )
}

fn balance(f: &Fixture, who: &Address) -> i128 {
    token::Client::new(&f.env, &f.token).balance(who)
}

#[test]
fn the_money_leaves_the_owner_and_sits_in_the_contract() {
    let f = setup();
    let id = make(&f, 200);

    assert_eq!(balance(&f, &f.owner), 800);
    assert_eq!(balance(&f, &f.pledge.address), 200);
    assert_eq!(f.pledge.get(&id).status, Status::Pending);
}

#[test]
fn nobody_can_take_it_back_before_the_deadline() {
    let f = setup();
    let id = make(&f, 200);

    assert_eq!(f.pledge.try_resolve(&id, &true), Err(Ok(Error::TooEarly)));
    assert_eq!(
        f.pledge.try_slash(&id, &f.stranger),
        Err(Ok(Error::StillTheirCall))
    );
    assert_eq!(balance(&f, &f.owner), 800);
}

#[test]
fn a_kept_pledge_comes_back_whole() {
    let f = setup();
    let id = make(&f, 200);
    f.env.ledger().set_timestamp(NOW + WEEK);

    assert_eq!(f.pledge.resolve(&id, &true), Status::Kept);
    assert_eq!(balance(&f, &f.owner), 1_000);
    assert_eq!(balance(&f, &f.pledge.address), 0);
}

#[test]
fn a_broken_pledge_goes_where_it_was_promised() {
    let f = setup();
    let id = make(&f, 200);
    f.env.ledger().set_timestamp(NOW + WEEK);

    assert_eq!(f.pledge.resolve(&id, &false), Status::Broken);
    assert_eq!(balance(&f, &f.charity), 200);
    assert_eq!(balance(&f, &f.owner), 800);
}

#[test]
fn a_silent_witness_does_not_lock_the_money_up_forever() {
    let f = setup();
    let id = make(&f, 200);
    f.env.ledger().set_timestamp(NOW + WEEK + GRACE);

    /* Anybody at all, not Rinde and not the witness. */
    assert_eq!(f.pledge.slash(&id, &f.stranger), Status::Slashed);
    assert_eq!(balance(&f, &f.charity), 200);
    assert_eq!(balance(&f, &f.pledge.address), 0);
}

#[test]
fn the_witness_keeps_their_grace_period_to_themselves() {
    let f = setup();
    let id = make(&f, 200);
    f.env.ledger().set_timestamp(NOW + WEEK + GRACE - 1);

    assert_eq!(
        f.pledge.try_slash(&id, &f.stranger),
        Err(Ok(Error::StillTheirCall))
    );

    /* And can still answer right up to the last second of it. */
    assert_eq!(f.pledge.resolve(&id, &true), Status::Kept);
}

#[test]
fn a_settled_pledge_cannot_pay_out_twice() {
    let f = setup();
    let id = make(&f, 200);
    f.env.ledger().set_timestamp(NOW + WEEK);
    f.pledge.resolve(&id, &true);

    assert_eq!(
        f.pledge.try_resolve(&id, &false),
        Err(Ok(Error::AlreadySettled))
    );
    f.env.ledger().set_timestamp(NOW + WEEK + GRACE);
    assert_eq!(
        f.pledge.try_slash(&id, &f.stranger),
        Err(Ok(Error::AlreadySettled))
    );
    assert_eq!(balance(&f, &f.owner), 1_000);
}

#[test]
fn you_cannot_witness_your_own_pledge() {
    let f = setup();
    assert_eq!(
        f.pledge.try_create(
            &f.owner,
            &f.token,
            &100,
            &String::from_str(&f.env, "Mark my own homework"),
            &f.owner,
            &f.charity,
            &(NOW + WEEK)
        ),
        Err(Ok(Error::WitnessIsOwner))
    );
}

#[test]
fn a_broken_pledge_cannot_pay_you_back() {
    let f = setup();
    assert_eq!(
        f.pledge.try_create(
            &f.owner,
            &f.token,
            &100,
            &String::from_str(&f.env, "Nothing at stake"),
            &f.witness,
            &f.owner,
            &(NOW + WEEK)
        ),
        Err(Ok(Error::ForfeitIsOwner))
    );
}

#[test]
fn a_deadline_in_the_past_is_refused() {
    let f = setup();
    assert_eq!(
        f.pledge.try_create(
            &f.owner,
            &f.token,
            &100,
            &String::from_str(&f.env, "Yesterday"),
            &f.witness,
            &f.charity,
            &(NOW - 1)
        ),
        Err(Ok(Error::BadDeadline))
    );
}

#[test]
fn a_pledge_of_nothing_is_refused() {
    let f = setup();
    for amount in [0_i128, -1] {
        assert_eq!(
            f.pledge.try_create(
                &f.owner,
                &f.token,
                &amount,
                &String::from_str(&f.env, "Nothing"),
                &f.witness,
                &f.charity,
                &(NOW + WEEK)
            ),
            Err(Ok(Error::BadAmount))
        );
    }
}

#[test]
fn an_owner_can_see_every_pledge_they_made() {
    let f = setup();
    let first = make(&f, 100);
    let second = make(&f, 50);
    let mine = f.pledge.of(&f.owner);

    assert_eq!(mine.len(), 2);
    assert_eq!(mine.get(0).unwrap(), first);
    assert_eq!(mine.get(1).unwrap(), second);
}

#[test]
fn the_app_can_say_when_a_keeper_could_step_in() {
    let f = setup();
    let id = make(&f, 100);
    assert_eq!(f.pledge.open_to_keepers_at(&id), NOW + WEEK + GRACE);
}

#[test]
fn a_pledge_that_does_not_exist_answers_rather_than_panics() {
    let f = setup();
    assert!(matches!(f.pledge.try_get(&404), Err(Ok(Error::NoSuchPledge))));
}
