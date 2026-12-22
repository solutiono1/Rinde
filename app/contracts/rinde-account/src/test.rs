#![cfg(test)]

//! Each test is named after what it stops happening.

use super::*;
use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    auth::ContractContext,
    testutils::{Address as _, Ledger},
    vec, Address, Env, IntoVal, Symbol,
};

const NOW: u64 = 1_765_000_000;

fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}

fn public(env: &Env, signing: &SigningKey) -> BytesN<32> {
    BytesN::from_array(env, &signing.verifying_key().to_bytes())
}

fn sign(env: &Env, signing: &SigningKey, payload: &BytesN<32>) -> AccountSignature {
    AccountSignature::Ed25519(
        public(env, signing),
        BytesN::from_array(env, &signing.sign(&payload.to_array()).to_bytes()),
    )
}

/// An ordinary payment: somebody's address is asked to authorize a transfer.
fn spending(env: &Env) -> Vec<Context> {
    vec![
        env,
        Context::Contract(ContractContext {
            contract: Address::generate(env),
            fn_name: Symbol::new(env, "transfer"),
            args: vec![env, 100_i128.into_val(env)],
        }),
    ]
}

/// A call to this account asking to add a key.
fn adding_a_key(env: &Env, account: &Address) -> Vec<Context> {
    vec![
        env,
        Context::Contract(ContractContext {
            contract: account.clone(),
            fn_name: Symbol::new(env, "add_signer"),
            args: vec![env],
        }),
    ]
}

struct Fixture {
    env: Env,
    account: Address,
    owner: SigningKey,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    let owner = key(1);
    let account = env.register(RindeAccount, (public(&env, &owner), 100_u32));
    Fixture { env, account, owner }
}

type CheckResult = Result<(), Result<Error, soroban_sdk::InvokeError>>;

fn check(
    fixture: &Fixture,
    signatures: Vec<AccountSignature>,
    contexts: Vec<Context>,
) -> CheckResult {
    let payload = BytesN::from_array(&fixture.env, &[7; 32]);
    fixture.env.try_invoke_contract_check_auth::<Error>(
        &fixture.account,
        &payload,
        signatures.into_val(&fixture.env),
        &contexts,
    )
}

/// Reads as the contract's own error rather than a nest of Results.
fn refused(error: Error) -> CheckResult {
    Err(Ok(error))
}

fn signatures(fixture: &Fixture, keys: &[&SigningKey]) -> Vec<AccountSignature> {
    let payload = BytesN::from_array(&fixture.env, &[7; 32]);
    let mut out: Vec<AccountSignature> = Vec::new(&fixture.env);
    let mut sorted: soroban_sdk::Vec<AccountSignature> = Vec::new(&fixture.env);
    for signing in keys {
        sorted.push_back(sign(&fixture.env, signing, &payload));
    }
    /* The contract wants them ordered by key, so the tests order them the way
       a real client would rather than relying on the order they were made. */
    let mut remaining = sorted.clone();
    while !remaining.is_empty() {
        let mut lowest = remaining.get(0).unwrap();
        for candidate in remaining.iter() {
            if candidate.id(&fixture.env) < lowest.id(&fixture.env) {
                lowest = candidate;
            }
        }
        out.push_back(lowest.clone());
        let mut left: Vec<AccountSignature> = Vec::new(&fixture.env);
        for candidate in remaining.iter() {
            if candidate.id(&fixture.env) != lowest.id(&fixture.env) {
                left.push_back(candidate);
            }
        }
        remaining = left;
    }
    out
}

#[test]
fn the_owner_key_authorizes_a_payment() {
    let f = setup();
    let owner = &f.owner;
    assert_eq!(check(&f, signatures(&f, &[owner]), spending(&f.env)), Ok(()));
}

#[test]
fn a_key_that_is_not_on_the_account_authorizes_nothing() {
    let f = setup();
    let stranger = key(9);
    assert_eq!(
        check(&f, signatures(&f, &[&stranger]), spending(&f.env)),
        refused(Error::UnknownSigner)
    );
}

#[test]
fn an_empty_bundle_authorizes_nothing() {
    let f = setup();
    assert_eq!(
        check(&f, Vec::new(&f.env), spending(&f.env)),
        refused(Error::NoSignatures)
    );
}

#[test]
fn one_key_cannot_be_sent_twice_to_reach_the_threshold() {
    let f = setup();
    let payload = BytesN::from_array(&f.env, &[7; 32]);
    let once = sign(&f.env, &f.owner, &payload);
    let twice = vec![&f.env, once.clone(), once];
    assert_eq!(
        check(&f, twice, spending(&f.env)),
        refused(Error::SignaturesOutOfOrder)
    );
}

#[test]
fn a_session_key_can_spend() {
    let f = setup();
    let agent = key(2);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    client.add_signer(&public(&f.env, &agent), &100, &(NOW + 3600), &Scheme::Ed25519);

    assert_eq!(check(&f, signatures(&f, &[&agent]), spending(&f.env)), Ok(()));
}

#[test]
fn a_session_key_cannot_add_a_key() {
    let f = setup();
    let agent = key(2);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    client.add_signer(&public(&f.env, &agent), &100, &(NOW + 3600), &Scheme::Ed25519);

    assert_eq!(
        check(
            &f,
            signatures(&f, &[&agent]),
            adding_a_key(&f.env, &f.account)
        ),
        refused(Error::SessionCannotManageKeys)
    );
}

#[test]
fn a_session_key_stops_working_at_its_expiry() {
    let f = setup();
    let agent = key(2);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    client.add_signer(&public(&f.env, &agent), &100, &(NOW + 60), &Scheme::Ed25519);

    f.env.ledger().set_timestamp(NOW + 61);
    assert_eq!(
        check(&f, signatures(&f, &[&agent]), spending(&f.env)),
        refused(Error::SignerExpired)
    );
}

#[test]
fn an_owner_key_still_works_after_a_session_key_has_died() {
    let f = setup();
    let agent = key(2);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    client.add_signer(&public(&f.env, &agent), &100, &(NOW + 60), &Scheme::Ed25519);

    f.env.ledger().set_timestamp(NOW + 10_000);
    assert_eq!(check(&f, signatures(&f, &[&f.owner]), spending(&f.env)), Ok(()));
}

#[test]
fn half_the_weight_is_not_enough() {
    let f = setup();
    let second = key(3);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    client.add_signer(&public(&f.env, &second), &50, &0, &Scheme::Ed25519);
    client.set_threshold(&150);

    assert_eq!(
        check(&f, signatures(&f, &[&second]), spending(&f.env)),
        refused(Error::BelowThreshold)
    );
    assert_eq!(
        check(&f, signatures(&f, &[&f.owner, &second]), spending(&f.env)),
        Ok(())
    );
}

#[test]
fn the_account_cannot_be_left_with_nobody_able_to_sign() {
    let f = setup();
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();

    let owner_key = public(&f.env, &f.owner);
    assert_eq!(
        client.try_remove_signer(&owner_key),
        Err(Ok(Error::WouldLockOut))
    );
}

#[test]
fn a_threshold_no_owner_key_could_reach_is_refused() {
    let f = setup();
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    assert_eq!(client.try_set_threshold(&101), Err(Ok(Error::WouldLockOut)));
    assert_eq!(client.try_set_threshold(&0), Err(Ok(Error::BadThreshold)));
}

#[test]
fn a_session_key_does_not_count_towards_being_able_to_reopen_the_account() {
    let f = setup();
    let agent = key(2);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    client.add_signer(&public(&f.env, &agent), &100, &(NOW + 3600), &Scheme::Ed25519);

    /* Two keys on the account, but only one of them is permanent, so taking
       the owner key off would strand it when the session expires. */
    assert_eq!(
        client.try_remove_signer(&public(&f.env, &f.owner)),
        Err(Ok(Error::WouldLockOut))
    );
}

#[test]
fn keys_can_be_listed_and_swapped() {
    let f = setup();
    let replacement = key(4);
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();

    client.add_signer(&public(&f.env, &replacement), &100, &0, &Scheme::Ed25519);
    assert_eq!(client.signers().len(), 2);

    /* Recovery, in one sentence: add the new key, remove the old one, and the
       address never changes. */
    client.remove_signer(&public(&f.env, &f.owner));
    assert_eq!(client.signers().len(), 1);
    assert_eq!(check(&f, signatures(&f, &[&replacement]), spending(&f.env)), Ok(()));
    assert_eq!(
        check(&f, signatures(&f, &[&f.owner]), spending(&f.env)),
        refused(Error::UnknownSigner)
    );
}

#[test]
fn the_same_key_cannot_be_added_twice() {
    let f = setup();
    let client = RindeAccountClient::new(&f.env, &f.account);
    f.env.mock_all_auths();
    assert_eq!(
        client.try_add_signer(&public(&f.env, &f.owner), &10, &0, &Scheme::Ed25519),
        Err(Ok(Error::SignerExists))
    );
}

/* ---- Post-quantum signing, CAP-0087 ----------------------------------- */

/// An ML-DSA-65 key, its id on the account, and a signature over the payload.
///
/// The key material is generated by a real FIPS 204 implementation and the
/// signature is produced by it, so these tests exercise the host's verifier
/// rather than a fixture that agrees with itself.
fn ml_dsa_signer(env: &Env) -> (BytesN<32>, fips204::ml_dsa_65::PrivateKey, BytesN<1952>) {
    use fips204::traits::SerDes;
    let (public, private) = fips204::ml_dsa_65::try_keygen().unwrap();
    let bytes = public.into_bytes();
    let key: BytesN<1952> = BytesN::from_array(env, &bytes);
    let id: BytesN<32> = env.crypto().sha256(&Bytes::from(key.clone())).into();
    (id, private, key)
}

fn ml_dsa_sign(
    env: &Env,
    private: &fips204::ml_dsa_65::PrivateKey,
    key: &BytesN<1952>,
    message: &[u8; 32],
) -> AccountSignature {
    use fips204::traits::Signer;
    let signature = private.try_sign(message, &[]).unwrap();
    AccountSignature::MlDsa65(key.clone(), BytesN::from_array(env, &signature))
}

#[test]
fn a_post_quantum_key_authorizes_a_payment() {
    let fixture = setup();
    let (id, private, pk) = ml_dsa_signer(&fixture.env);
    fixture.env.mock_all_auths();
    RindeAccountClient::new(&fixture.env, &fixture.account)
        .add_signer(&id, &100, &0, &Scheme::MlDsa65);

    let signature = ml_dsa_sign(&fixture.env, &private, &pk, &[7; 32]);
    let mut bundle: Vec<AccountSignature> = Vec::new(&fixture.env);
    bundle.push_back(signature);

    assert_eq!(check(&fixture, bundle, spending(&fixture.env)), Ok(()));
}

#[test]
fn a_post_quantum_signature_over_the_wrong_payload_authorizes_nothing() {
    let fixture = setup();
    let (id, private, pk) = ml_dsa_signer(&fixture.env);
    fixture.env.mock_all_auths();
    RindeAccountClient::new(&fixture.env, &fixture.account)
        .add_signer(&id, &100, &0, &Scheme::MlDsa65);

    /* The account checks a payload of sevens. This signs eights. */
    let signature = ml_dsa_sign(&fixture.env, &private, &pk, &[8; 32]);
    let mut bundle: Vec<AccountSignature> = Vec::new(&fixture.env);
    bundle.push_back(signature);

    /* The host traps on a signature that does not verify, so this is not one
       of the contract's own errors. It never reaches the threshold sum. */
    assert!(check(&fixture, bundle, spending(&fixture.env)).is_err());
}

#[test]
fn a_post_quantum_key_that_is_not_on_the_account_authorizes_nothing() {
    let fixture = setup();

    /* A second, unrelated key. It signs correctly; it is simply not a signer
       on this account, and the digest it is filed under is not stored. */
    let (_, other_private, other_pk) = ml_dsa_signer(&fixture.env);
    let signature = ml_dsa_sign(&fixture.env, &other_private, &other_pk, &[7; 32]);
    let mut bundle: Vec<AccountSignature> = Vec::new(&fixture.env);
    bundle.push_back(signature);

    assert_eq!(
        check(&fixture, bundle, spending(&fixture.env)),
        refused(Error::UnknownSigner)
    );
}

#[test]
fn a_key_added_for_one_scheme_cannot_sign_with_the_other() {
    let fixture = setup();
    let (id, private, pk) = ml_dsa_signer(&fixture.env);
    fixture.env.mock_all_auths();
    /* The same thirty-two bytes, but filed as an Ed25519 key. The ML-DSA
       signature below verifies and is still refused, because the entry says
       this key does not sign that way. */
    RindeAccountClient::new(&fixture.env, &fixture.account)
        .add_signer(&id, &100, &0, &Scheme::Ed25519);

    let signature = ml_dsa_sign(&fixture.env, &private, &pk, &[7; 32]);
    let mut bundle: Vec<AccountSignature> = Vec::new(&fixture.env);
    bundle.push_back(signature);

    assert_eq!(
        check(&fixture, bundle, spending(&fixture.env)),
        refused(Error::WrongScheme)
    );
}
