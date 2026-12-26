#![cfg(test)]

//! Each test is named after what it stops happening.

use super::*;
use soroban_sdk::{testutils::Address as _, testutils::Ledger as _, token, Address, Env};

/// One token, in stroops. Stellar carries seven decimal places.
const UNIT: i128 = 10_000_000;
const YEAR: u64 = 31_536_000;
const DAY: u64 = 86_400;

/// What FOBXX was paying on 2026-11-27: 3.84% seven day current yield,
/// read off Franklin Templeton's own fund page. Rinde keeps 84 of those
/// basis points, so a holder sees 3.00%.
const GROSS: u32 = 384;
const SPREAD: u32 = 84;
const NET: u32 = 300;

struct Fixture {
    env: Env,
    fund: RindeFundClient<'static>,
    token: Address,
    coin: token::Client<'static>,
    admin: Address,
    amara: Address,
    bode: Address,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = 1_000_000);

    let issuer = Address::generate(&env);
    let token = env.register_stellar_asset_contract_v2(issuer).address();
    let minter = token::StellarAssetClient::new(&env, &token);

    let admin = Address::generate(&env);
    let amara = Address::generate(&env);
    let bode = Address::generate(&env);
    for who in [&admin, &amara, &bode] {
        minter.mint(who, &(10_000 * UNIT));
    }

    let id = env.register(
        RindeFund,
        (admin.clone(), token.clone(), GROSS, SPREAD),
    );

    Fixture {
        fund: RindeFundClient::new(&env, &id),
        coin: token::Client::new(&env, &token),
        token,
        admin,
        amara,
        bode,
        env,
    }
}

fn pass(f: &Fixture, seconds: u64) {
    f.env
        .ledger()
        .with_mut(|l| l.timestamp = l.timestamp + seconds);
}

#[test]
fn a_deposit_buys_one_share_a_unit() {
    let f = setup();
    assert_eq!(f.fund.deposit(&f.amara, &(100 * UNIT)), 100 * UNIT);
    assert_eq!(f.fund.position(&f.amara).shares, 100 * UNIT);
    assert_eq!(f.coin.balance(&f.amara), 9_900 * UNIT);
    assert_eq!(f.fund.pot(), 100 * UNIT);
}

#[test]
fn shares_grow_by_the_second_without_anybody_calling() {
    let f = setup();
    f.fund.deposit(&f.amara, &(1_000 * UNIT));

    pass(&f, YEAR);

    /* 3.00% of 1000 is 30, and nobody had to press anything. */
    let after = f.fund.position(&f.amara);
    assert_eq!(after.pending, 30 * UNIT);
    assert_eq!(after.shares, 1_030 * UNIT);
    assert_eq!(after.net_bps, NET);
}

#[test]
fn rinde_takes_its_spread_out_of_the_yield_and_not_the_principal() {
    let f = setup();
    f.fund.deposit(&f.amara, &(1_000 * UNIT));
    pass(&f, YEAR);

    /* Gross would be 38.4. The holder gets 30. The 8.4 is the spread, and
       the principal is untouched either way. */
    let net = f.fund.position(&f.amara).pending;
    let gross = 1_000 * UNIT * GROSS as i128 / 10_000;
    assert_eq!(net, 30 * UNIT);
    assert_eq!(gross - net, 84_000_000);
    assert_eq!(f.fund.gross_bps(), GROSS);
    assert_eq!(f.fund.spread_bps(), SPREAD);
    assert_eq!(f.fund.net_bps(), NET);
}

#[test]
fn a_redemption_takes_only_what_was_asked_and_the_rest_keeps_earning() {
    let f = setup();
    f.fund.deposit(&f.amara, &(1_000 * UNIT));
    pass(&f, 30 * DAY);

    /* A payment of 40 comes in. Forty leaves the fund. Nine hundred and
       sixty plus the accrual stays in and goes on earning. This is the
       whole productive balance idea in one assertion. */
    let accrued = f.fund.position(&f.amara).pending;
    assert_eq!(accrued, 24_657_534);

    let left = f.fund.redeem(&f.amara, &(40 * UNIT));
    assert_eq!(left, 960 * UNIT + accrued);
    assert_eq!(f.coin.balance(&f.amara), 9_040 * UNIT);

    pass(&f, 30 * DAY);
    assert!(f.fund.position(&f.amara).pending > 0);
}

#[test]
fn redeeming_more_than_you_hold_is_refused() {
    let f = setup();
    f.fund.deposit(&f.amara, &(10 * UNIT));
    assert_eq!(
        f.fund.try_redeem(&f.amara, &(11 * UNIT)),
        Err(Ok(Error::NotEnoughShares))
    );
}

#[test]
fn a_fund_that_cannot_pay_says_so_instead_of_spending_somebody_else() {
    let f = setup();
    f.fund.deposit(&f.amara, &(100 * UNIT));
    f.fund.deposit(&f.bode, &(100 * UNIT));
    pass(&f, YEAR);

    /* Amara is owed 103. The pot holds 200 and Bode's 103 is in there too,
       so 103 still clears. */
    f.fund.redeem(&f.amara, &(103 * UNIT));

    /* Now the pot is 97 and Bode is owed 103. The missing 6 is the yield
       nobody funded. The fund refuses rather than handing Bode the last of
       the pot and leaving a hole. */
    assert_eq!(f.fund.pot(), 97 * UNIT);
    assert_eq!(
        f.fund.try_redeem(&f.bode, &(103 * UNIT)),
        Err(Ok(Error::PotTooSmall))
    );

    /* Topping the pot up is what makes it good, and on testnet that is
       exactly where the yield comes from. */
    f.fund.top_up(&(10 * UNIT));
    assert_eq!(f.fund.redeem(&f.bode, &(103 * UNIT)), 0);
}

#[test]
fn the_pot_is_measured_against_every_share_in_issue() {
    let f = setup();
    f.fund.deposit(&f.amara, &(100 * UNIT));
    f.fund.deposit(&f.bode, &(100 * UNIT));
    assert_eq!(f.fund.issued(), 200 * UNIT);
    assert_eq!(f.fund.pot(), 200 * UNIT);

    pass(&f, YEAR);
    /* Accrual is only written down when a position is touched, so issued
       moves on the deposit, not on the clock. */
    f.fund.deposit(&f.amara, &UNIT);
    assert_eq!(f.fund.issued(), 201 * UNIT + 3 * UNIT);
    /* Three tokens of that are yield the pot does not hold yet. */
    assert_eq!(f.fund.pot(), 201 * UNIT);
    assert!(f.fund.issued() > f.fund.pot());
}

#[test]
fn accrual_is_written_down_before_a_second_deposit_lands() {
    let f = setup();
    f.fund.deposit(&f.amara, &(1_000 * UNIT));
    pass(&f, YEAR);
    f.fund.deposit(&f.amara, &(1_000 * UNIT));

    /* 1000 plus a year of yield plus 1000, and nothing lost in between. */
    let now = f.fund.position(&f.amara);
    assert_eq!(now.shares, 2_030 * UNIT);
    assert_eq!(now.pending, 0);
    assert_eq!(now.since, 1_000_000 + YEAR);
}

#[test]
fn an_empty_position_earns_nothing_and_reads_cleanly() {
    let f = setup();
    pass(&f, YEAR);
    let empty = f.fund.position(&f.bode);
    assert_eq!(empty.shares, 0);
    assert_eq!(empty.pending, 0);
}

#[test]
fn nothing_can_be_deposited_or_redeemed_in_zeroes_or_negatives() {
    let f = setup();
    assert_eq!(
        f.fund.try_deposit(&f.amara, &0),
        Err(Ok(Error::BadAmount))
    );
    assert_eq!(
        f.fund.try_deposit(&f.amara, &-(5 * UNIT)),
        Err(Ok(Error::BadAmount))
    );
    assert_eq!(f.fund.try_redeem(&f.amara, &0), Err(Ok(Error::BadAmount)));
    assert_eq!(f.fund.try_top_up(&-UNIT), Err(Ok(Error::BadAmount)));
}

#[test]
fn a_rate_no_money_market_fund_pays_is_refused() {
    let f = setup();
    /* Eleven percent is not a government money fund, it is a story. */
    assert_eq!(f.fund.try_set_rates(&1_100, &0), Err(Ok(Error::BadRate)));
    assert_eq!(f.fund.gross_bps(), GROSS);
}

#[test]
fn a_spread_bigger_than_the_yield_it_comes_out_of_is_refused() {
    let f = setup();
    assert_eq!(
        f.fund.try_set_rates(&300, &400),
        Err(Ok(Error::SpreadTooLarge))
    );
    assert_eq!(f.fund.spread_bps(), SPREAD);
}

#[test]
fn a_rate_change_does_not_rewrite_what_already_accrued() {
    /* Accrual is worked out from the holder's `since` at whatever rate is
       current, so a rate changed while somebody has unsettled time reprices
       that time. Settling every holder first needs an accumulator this
       contract does not have, so instead the rate stops being changeable
       the moment anybody holds anything. */
    let f = setup();
    f.fund.deposit(&f.amara, &(1_000 * UNIT));
    pass(&f, YEAR);

    assert_eq!(f.fund.try_set_rates(&0, &0), Err(Ok(Error::RatesLocked)));

    /* And the year they earned is still theirs, at the rate they were told. */
    let now = f.fund.position(&f.amara);
    assert_eq!(now.shares, 1_030 * UNIT);
}

#[test]
fn the_rate_can_still_be_set_before_anybody_holds_anything() {
    let f = setup();
    f.fund.set_rates(&500, &100);
    assert_eq!(f.fund.gross_bps(), 500);
    assert_eq!(f.fund.spread_bps(), 100);
}

#[test]
fn the_admin_and_the_token_are_the_ones_it_was_opened_with() {
    let f = setup();
    assert_eq!(f.fund.admin(), f.admin);
    assert_eq!(f.fund.token(), f.token);
}

#[test]
#[should_panic(expected = "InvalidAction")]
fn a_stranger_cannot_move_the_rates() {
    let f = setup();
    f.env.set_auths(&[]);
    f.fund.set_rates(&900, &0);
}

#[test]
#[should_panic(expected = "InvalidAction")]
fn a_redemption_nobody_signed_for_does_not_happen() {
    let f = setup();
    f.fund.deposit(&f.amara, &(100 * UNIT));
    f.env.set_auths(&[]);
    f.fund.redeem(&f.amara, &(100 * UNIT));
}
