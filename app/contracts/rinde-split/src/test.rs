#![cfg(test)]

//! Each test is named after what it stops happening.

use super::*;
use soroban_sdk::{testutils::Address as _, token, vec, Address, Env, String};

struct Fixture {
    env: Env,
    split: RindeSplitClient<'static>,
    token: Address,
    paid: Address,
    jules: Address,
    ade: Address,
    mira: Address,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();

    let issuer = Address::generate(&env);
    let token = env.register_stellar_asset_contract_v2(issuer).address();
    let minter = token::StellarAssetClient::new(&env, &token);

    let paid = Address::generate(&env);
    let jules = Address::generate(&env);
    let ade = Address::generate(&env);
    let mira = Address::generate(&env);
    for who in [&jules, &ade, &mira] {
        minter.mint(who, &100);
    }

    Fixture {
        split: RindeSplitClient::new(&env, &env.register(RindeSplit, ())),
        token,
        paid,
        jules,
        ade,
        mira,
        env,
    }
}

fn dinner(f: &Fixture) -> u32 {
    f.split.create(
        &f.paid,
        &f.token,
        &String::from_str(&f.env, "Dinner at Oliva"),
        &vec![
            &f.env,
            Owed {
                member: f.jules.clone(),
                amount: 18,
            },
            Owed {
                member: f.ade.clone(),
                amount: 18,
            },
            Owed {
                member: f.mira.clone(),
                amount: 18,
            },
        ],
    )
}

fn balance(f: &Fixture, who: &Address) -> i128 {
    token::Client::new(&f.env, &f.token).balance(who)
}

#[test]
fn a_tab_is_written_down_before_any_money_moves() {
    let f = setup();
    let id = dinner(&f);

    assert_eq!(f.split.get(&id).total, 54);
    assert_eq!(f.split.outstanding(&id), 54);
    assert_eq!(balance(&f, &f.paid), 0);
    assert_eq!(balance(&f, &f.jules), 100);
}

#[test]
fn settling_pays_the_person_who_paid_for_everyone() {
    let f = setup();
    let id = dinner(&f);

    assert_eq!(f.split.settle(&id, &f.jules), 36);
    assert_eq!(balance(&f, &f.jules), 82);
    assert_eq!(balance(&f, &f.paid), 18);

    /* Nothing sits in the contract at any point. */
    assert_eq!(balance(&f, &f.split.address), 0);
}

#[test]
fn nobody_pays_twice() {
    let f = setup();
    let id = dinner(&f);
    f.split.settle(&id, &f.jules);

    assert_eq!(
        f.split.try_settle(&id, &f.jules),
        Err(Ok(Error::AlreadySettled))
    );
    assert_eq!(balance(&f, &f.jules), 82);
}

#[test]
fn somebody_who_is_not_on_the_tab_cannot_settle_it() {
    let f = setup();
    let id = dinner(&f);
    let stranger = Address::generate(&f.env);

    assert_eq!(
        f.split.try_settle(&id, &stranger),
        Err(Ok(Error::NotOnThisSplit))
    );
}

#[test]
fn the_tab_closes_when_the_last_person_pays() {
    let f = setup();
    let id = dinner(&f);

    assert_eq!(f.split.settle(&id, &f.jules), 36);
    assert_eq!(f.split.settle(&id, &f.ade), 18);
    assert_eq!(f.split.settle(&id, &f.mira), 0);

    assert_eq!(f.split.outstanding(&id), 0);
    assert_eq!(balance(&f, &f.paid), 54);
    for share in f.split.shares(&id).iter() {
        assert!(share.settled);
    }
}

#[test]
fn the_same_person_cannot_be_on_a_tab_twice() {
    let f = setup();
    assert_eq!(
        f.split.try_create(
            &f.paid,
            &f.token,
            &String::from_str(&f.env, "Twice"),
            &vec![
                &f.env,
                Owed {
                    member: f.jules.clone(),
                    amount: 10
                },
                Owed {
                    member: f.jules.clone(),
                    amount: 10
                },
            ],
        ),
        Err(Ok(Error::DuplicateMember))
    );
}

#[test]
fn the_person_who_paid_cannot_owe_themselves() {
    let f = setup();
    assert_eq!(
        f.split.try_create(
            &f.paid,
            &f.token,
            &String::from_str(&f.env, "Myself"),
            &vec![
                &f.env,
                Owed {
                    member: f.paid.clone(),
                    amount: 10
                }
            ],
        ),
        Err(Ok(Error::MemberIsCreator))
    );
}

#[test]
fn an_empty_tab_is_refused() {
    let f = setup();
    assert_eq!(
        f.split.try_create(
            &f.paid,
            &f.token,
            &String::from_str(&f.env, "Nobody"),
            &vec![&f.env],
        ),
        Err(Ok(Error::NoMembers))
    );
}

#[test]
fn a_share_of_nothing_is_refused() {
    let f = setup();
    for amount in [0_i128, -5] {
        assert_eq!(
            f.split.try_create(
                &f.paid,
                &f.token,
                &String::from_str(&f.env, "Nothing"),
                &vec![
                    &f.env,
                    Owed {
                        member: f.jules.clone(),
                        amount
                    }
                ],
            ),
            Err(Ok(Error::BadShare))
        );
    }
}

#[test]
fn a_tab_longer_than_a_dinner_is_refused() {
    let f = setup();
    let mut many: Vec<Owed> = Vec::new(&f.env);
    for _ in 0..(MAX_MEMBERS + 1) {
        many.push_back(Owed {
            member: Address::generate(&f.env),
            amount: 1,
        });
    }
    assert_eq!(
        f.split.try_create(
            &f.paid,
            &f.token,
            &String::from_str(&f.env, "Payroll"),
            &many
        ),
        Err(Ok(Error::TooManyMembers))
    );
}

#[test]
fn both_sides_of_a_tab_can_find_it() {
    let f = setup();
    let id = dinner(&f);

    assert_eq!(f.split.created_by(&f.paid), vec![&f.env, id]);
    assert_eq!(f.split.owed_by(&f.jules), vec![&f.env, id]);
    assert_eq!(f.split.owed_by(&f.paid).len(), 0);
}

#[test]
fn a_split_that_does_not_exist_answers_rather_than_panics() {
    let f = setup();
    assert!(matches!(f.split.try_get(&404), Err(Ok(Error::NoSuchSplit))));
    assert!(matches!(
        f.split.try_settle(&404, &f.jules),
        Err(Ok(Error::NoSuchSplit))
    ));
}
