#![no_std]

//! The Rinde account.
//!
//! A Soroban custom account. The address a person's money sits at is this
//! contract, not a bare keypair, which is what makes the rest of Rinde
//! possible: keys can be added and taken away without the address changing,
//! and a key can be handed out that expires on its own.
//!
//! Two kinds of key:
//!
//! - **Owner keys** have no expiry. Today Rinde's custodian holds one
//!   (SECURITY.md section 2.1). Recovery is adding a new one and removing the
//!   old, which is why losing a phone is not losing the money.
//! - **Session keys** carry an expiry and are for agents, API keys and
//!   anything that should stop working on its own. A session key can authorize
//!   spending. It can never add a key, remove one, or move the threshold.
//!
//! That last sentence is the point of the contract. A stolen session key
//! cannot make itself permanent, and it stops working on its own.
//!
//! Be clear about what it does not do, because the shape invites the
//! assumption: a session key is not scoped. It carries an expiry and nothing
//! else. Within its lifetime it can authorize any spend, of any size, to
//! anywhere, exactly as an owner key can. Per-key limits on amount, asset or
//! destination are a real thing to build and they are not built here. Nothing
//! in Rinde issues one today; the custodian holds an owner key and signs
//! server side, and a leash is where a capped allowance actually lives.

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    Bytes, BytesN, Env, Symbol, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// No signature was offered at all.
    NoSignatures = 1,
    /// A signature came from a key this account does not know.
    UnknownSigner = 2,
    /// The key was valid once. Its expiry has passed.
    SignerExpired = 3,
    /// The signatures that did verify do not add up to the threshold.
    BelowThreshold = 4,
    /// Signatures must be ordered by key, so none can be counted twice.
    SignaturesOutOfOrder = 5,
    /// That key is already on the account.
    SignerExists = 6,
    /// That key is not on the account.
    NoSuchSigner = 7,
    /// Removing it would leave the account with no way to reach the threshold.
    WouldLockOut = 8,
    /// A session key cannot change the locks.
    SessionCannotManageKeys = 9,
    /// A threshold of zero would let anybody through.
    BadThreshold = 10,
    /// This account does not authorize deploying contracts.
    UnsupportedContext = 11,
    WrongScheme = 12,
}

/// Which signature scheme a key on this account signs with.
///
/// Recorded when the key is added, and checked when it signs. Without it the
/// registry would hold Ed25519 keys and ML-DSA key digests in one namespace
/// and let the caller pick which way to read an entry, so the only thing
/// keeping the two apart would be sha256 and the curve. This makes a
/// mismatch an error instead.
#[contracttype]
#[derive(Clone, PartialEq)]
pub enum Scheme {
    Ed25519,
    MlDsa65,
}

/// A key on the account.
#[contracttype]
#[derive(Clone)]
pub struct Signer {
    /// What this key counts for against the threshold.
    pub weight: u32,
    /// Unix seconds. Zero means it never expires, which makes it an owner key.
    pub expires_at: u64,
    /// The scheme this key signs with. A signature of any other kind is
    /// refused even when it verifies.
    pub scheme: Scheme,
}

/// One signature in the bundle handed to `__check_auth`.
///
/// Two schemes, because Stellar is part way through a migration. Ed25519 is
/// what classic Stellar signs with today and what a quantum computer would
/// eventually break. ML-DSA-65 is the post-quantum scheme Protocol 30 added
/// in CAP-0087; it verifies inside a contract only, which is exactly what
/// this is, so a Rinde account can hold a quantum-resistant key years before
/// a classic G... account can.
#[contracttype]
#[derive(Clone)]
pub enum AccountSignature {
    Ed25519(BytesN<32>, BytesN<64>),
    MlDsa65(BytesN<1952>, BytesN<3309>),
}

impl AccountSignature {
    /// The thirty-two bytes this signature is filed under on the account.
    ///
    /// An ML-DSA-65 public key is 1952 bytes, which cannot be a storage key
    /// and would be wasteful as one. So the account stores the digest of the
    /// key and the signature carries the key itself, which the digest then
    /// has to match. Ed25519 keys are already thirty-two bytes and stand for
    /// themselves. Both end up in the same signer registry, with the same
    /// weights, the same expiry and the same threshold.
    pub(crate) fn id(&self, env: &Env) -> BytesN<32> {
        match self {
            AccountSignature::Ed25519(key, _) => key.clone(),
            AccountSignature::MlDsa65(key, _) => {
                env.crypto().sha256(&Bytes::from(key.clone())).into()
            }
        }
    }

    /// Which scheme this signature is, so the stored signer can be held to it.
    pub(crate) fn scheme(&self) -> Scheme {
        match self {
            AccountSignature::Ed25519(_, _) => Scheme::Ed25519,
            AccountSignature::MlDsa65(_, _) => Scheme::MlDsa65,
        }
    }

    /// Checks the signature, and panics if it does not hold.
    ///
    /// Both host functions trap rather than return false, so a forged
    /// signature never returns here at all.
    fn verify(&self, env: &Env, payload: &Bytes) {
        match self {
            AccountSignature::Ed25519(key, signature) => {
                env.crypto().ed25519_verify(key, payload, signature)
            }
            /* The context is the empty string. It is a domain separator for
               applications that reuse one key across protocols, and a Rinde
               key signs for this account and nothing else. */
            AccountSignature::MlDsa65(key, signature) => {
                env.crypto()
                    .ml_dsa_65_verify(key, payload, signature, &Bytes::new(env))
            }
        }
    }
}

#[contracttype]
pub enum Key {
    /// The signer record for one public key.
    Signer(BytesN<32>),
    /// Every key on the account, so the list can be read without an index.
    Keys,
    /// The weight a bundle of signatures has to reach.
    Threshold,
}

/* Every change to who can sign is an event, so an account's whole history of
   keys can be read back from the ledger without trusting our database. */

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Opened {
    #[topic]
    pub owner: BytesN<32>,
    pub weight: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignerAdded {
    #[topic]
    pub key: BytesN<32>,
    pub weight: u32,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignerRemoved {
    #[topic]
    pub key: BytesN<32>,
    pub weight: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ThresholdSet {
    pub threshold: u32,
}

/// The functions on this contract that change who can sign.
///
/// A session key is refused for every one of them, whatever its weight.
const MANAGEMENT: [&str; 3] = ["add_signer", "remove_signer", "set_threshold"];

#[contract]
pub struct RindeAccount;

#[contractimpl]
impl RindeAccount {
    /// Opens the account with one owner key.
    ///
    /// The threshold starts at that key's weight, so the account works from
    /// the first ledger and nothing has to be set up afterwards.
    pub fn __constructor(env: Env, owner: BytesN<32>, weight: u32) -> Result<(), Error> {
        if weight == 0 {
            return Err(Error::BadThreshold);
        }
        env.storage().instance().set(
            &Key::Signer(owner.clone()),
            &Signer {
                weight,
                expires_at: 0,
                /* The constructor takes a raw Ed25519 key. A post-quantum
                   owner is added afterwards with add_signer. */
                scheme: Scheme::Ed25519,
            },
        );
        let mut keys = Vec::new(&env);
        keys.push_back(owner.clone());
        env.storage().instance().set(&Key::Keys, &keys);
        env.storage().instance().set(&Key::Threshold, &weight);
        Opened { owner, weight }.publish(&env);
        Ok(())
    }

    /// Adds a key.
    ///
    /// `expires_at` of zero makes an owner key. Anything else makes a session
    /// key, which can spend and can never change this list.
    pub fn add_signer(
        env: Env,
        key: BytesN<32>,
        weight: u32,
        expires_at: u64,
        scheme: Scheme,
    ) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        if weight == 0 {
            return Err(Error::BadThreshold);
        }
        if env
            .storage()
            .instance()
            .has(&Key::Signer(key.clone()))
        {
            return Err(Error::SignerExists);
        }

        env.storage()
            .instance()
            .set(
                &Key::Signer(key.clone()),
                &Signer {
                    weight,
                    expires_at,
                    scheme,
                },
            );
        let mut keys = Self::keys(&env);
        keys.push_back(key.clone());
        env.storage().instance().set(&Key::Keys, &keys);

        SignerAdded {
            key,
            weight,
            expires_at,
        }
        .publish(&env);
        Ok(())
    }

    /// Takes a key off the account.
    ///
    /// Refused when what is left could not reach the threshold, because an
    /// account nobody can sign for is money nobody can move.
    pub fn remove_signer(env: Env, key: BytesN<32>) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        let signer: Signer = env
            .storage()
            .instance()
            .get(&Key::Signer(key.clone()))
            .ok_or(Error::NoSuchSigner)?;

        let threshold = Self::threshold(&env);
        let mut owner_weight: u32 = 0;
        let keys = Self::keys(&env);
        for other in keys.iter() {
            if other == key {
                continue;
            }
            let record: Signer = env
                .storage()
                .instance()
                .get(&Key::Signer(other))
                .ok_or(Error::NoSuchSigner)?;
            if record.expires_at == 0 {
                owner_weight = owner_weight.saturating_add(record.weight);
            }
        }
        if owner_weight < threshold {
            return Err(Error::WouldLockOut);
        }

        env.storage().instance().remove(&Key::Signer(key.clone()));
        let mut left = Vec::new(&env);
        for other in keys.iter() {
            if other != key {
                left.push_back(other);
            }
        }
        env.storage().instance().set(&Key::Keys, &left);

        SignerRemoved {
            key,
            weight: signer.weight,
        }
        .publish(&env);
        Ok(())
    }

    /// Moves the weight a bundle of signatures has to reach.
    pub fn set_threshold(env: Env, threshold: u32) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        if threshold == 0 {
            return Err(Error::BadThreshold);
        }
        let mut owner_weight: u32 = 0;
        for key in Self::keys(&env).iter() {
            if let Some(record) = env
                .storage()
                .instance()
                .get::<_, Signer>(&Key::Signer(key))
            {
                if record.expires_at == 0 {
                    owner_weight = owner_weight.saturating_add(record.weight);
                }
            }
        }
        if owner_weight < threshold {
            return Err(Error::WouldLockOut);
        }

        env.storage().instance().set(&Key::Threshold, &threshold);
        ThresholdSet { threshold }.publish(&env);
        Ok(())
    }

    /// Every key on the account, with what it counts for and when it dies.
    pub fn signers(env: Env) -> Vec<(BytesN<32>, Signer)> {
        let mut out = Vec::new(&env);
        for key in Self::keys(&env).iter() {
            if let Some(record) = env
                .storage()
                .instance()
                .get::<_, Signer>(&Key::Signer(key.clone()))
            {
                out.push_back((key, record));
            }
        }
        out
    }

    /// The weight a bundle of signatures has to reach.
    pub fn threshold(env: &Env) -> u32 {
        env.storage()
            .instance()
            .get(&Key::Threshold)
            .unwrap_or(u32::MAX)
    }

    fn keys(env: &Env) -> Vec<BytesN<32>> {
        env.storage()
            .instance()
            .get(&Key::Keys)
            .unwrap_or_else(|| Vec::new(env))
    }

    /// Is any of this asking to change who can sign?
    fn touches_management(env: &Env, contexts: &Vec<Context>) -> bool {
        let me = env.current_contract_address();
        for context in contexts.iter() {
            if let Context::Contract(call) = context {
                if call.contract == me {
                    for name in MANAGEMENT.iter() {
                        if call.fn_name == Symbol::new(env, name) {
                            return true;
                        }
                    }
                }
            }
        }
        false
    }
}

#[contractimpl]
impl CustomAccountInterface for RindeAccount {
    type Signature = Vec<AccountSignature>;
    type Error = Error;

    /// Decides whether this bundle of signatures authorizes this bundle of calls.
    ///
    /// Three rules, in order. Every signature has to come from a key on the
    /// account and verify. Keys are counted once, which is why the bundle has
    /// to be ordered. And a session key, whatever its weight, cannot be part
    /// of a call that changes the keys.
    #[allow(non_snake_case)]
    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: Vec<AccountSignature>,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Error> {
        if signatures.is_empty() {
            return Err(Error::NoSignatures);
        }
        for context in auth_contexts.iter() {
            match context {
                Context::Contract(_) => (),
                /* This account is for holding money, not for deploying code.
                   Nothing in Rinde needs it, so nothing is allowed it. */
                Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                    return Err(Error::UnsupportedContext)
                }
            }
        }

        let management = Self::touches_management(&env, &auth_contexts);
        let now = env.ledger().timestamp();
        let payload = signature_payload.into();

        let mut total: u32 = 0;
        let mut previous: Option<BytesN<32>> = None;
        for offered in signatures.iter() {
            let id = offered.id(&env);
            /* Strictly increasing, so the same key cannot be sent twice to
               reach the threshold on its own. */
            if let Some(last) = previous {
                if id <= last {
                    return Err(Error::SignaturesOutOfOrder);
                }
            }
            previous = Some(id.clone());

            let signer: Signer = env
                .storage()
                .instance()
                .get(&Key::Signer(id.clone()))
                .ok_or(Error::UnknownSigner)?;

            /* The entry says which scheme it was added for. A signature of
               another kind is refused here, before it is ever verified. */
            if signer.scheme != offered.scheme() {
                return Err(Error::WrongScheme);
            }

            if signer.expires_at != 0 {
                if now > signer.expires_at {
                    return Err(Error::SignerExpired);
                }
                if management {
                    return Err(Error::SessionCannotManageKeys);
                }
            }

            /* The host panics when this does not verify. A forged signature
               therefore never reaches the sum below. */
            offered.verify(&env, &payload);
            total = total.saturating_add(signer.weight);
        }

        if total < Self::threshold(&env) {
            return Err(Error::BelowThreshold);
        }
        Ok(())
    }
}

mod test;
