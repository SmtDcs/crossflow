extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use proptest::prelude::*;
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{storage::Temporary, Address as _, Ledger, MockAuth, MockAuthInvoke},
    xdr::{self, WriteXdr},
    IntoVal, TryFromVal,
};
use std::rc::Rc;

fn put(e: &Env, k: xdr::LedgerKey, data: xdr::LedgerEntryData) {
    e.host()
        .add_ledger_entry(
            &Rc::new(k),
            &Rc::new(xdr::LedgerEntry {
                data,
                ..Default::default()
            }),
            None,
        )
        .unwrap();
}

// Local deterministic test identities only. Create real host account and trustline entries.
fn account(e: &Env, n: u8, assets: &[xdr::Asset]) -> Address {
    let pk = SigningKey::from_bytes(&[n; 32]).verifying_key().to_bytes();
    let account_id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(pk)));
    put(
        e,
        xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
            account_id: account_id.clone(),
        }),
        xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: account_id.clone(),
            thresholds: xdr::Thresholds([1; 4]),
            ..Default::default()
        }),
    );
    for (index, sac) in assets.iter().enumerate() {
        let asset = match sac.clone() {
            xdr::Asset::CreditAlphanum4(a) => xdr::TrustLineAsset::CreditAlphanum4(a),
            xdr::Asset::CreditAlphanum12(a) => xdr::TrustLineAsset::CreditAlphanum12(a),
            _ => panic!(),
        };
        put(
            e,
            xdr::LedgerKey::Trustline(xdr::LedgerKeyTrustLine {
                account_id: account_id.clone(),
                asset: asset.clone(),
            }),
            xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
                account_id: account_id.clone(),
                asset,
                balance: if usize::from(n) == index + 1 {
                    1_000_000_000_000
                } else {
                    0
                },
                limit: i64::MAX,
                flags: 1,
                ..Default::default()
            }),
        );
    }
    Address::try_from_val(e, &xdr::ScAddress::Account(account_id)).unwrap()
}

struct Fixture {
    e: Env,
    c: MarketConfig,
    contract: Address,
    a: Intent,
    b: Intent,
    p: ClearingParams,
}
impl Fixture {
    fn new() -> Self {
        let e = Env::default();
        e.ledger().set_sequence_number(100);
        e.ledger().set_min_temp_entry_ttl(2);
        let usd = e.register_stellar_asset_contract_v2(Address::generate(&e));
        let eur = e.register_stellar_asset_contract_v2(Address::generate(&e));
        let assets = [usd.asset(), eur.asset()];
        let c = MarketConfig {
            usdc: usd.address(),
            eurc: eur.address(),
            admin: account(&e, 3, &[]),
            fee_recipient: account(&e, 4, &assets),
            max_protocol_fee_bps: 5,
            max_window_ledgers: 120,
            max_horizon_ledgers: 17280,
            version: 1,
        };
        let contract = e.register(CrossFlowSettlement, (c.clone(),));
        let make = |n, sell_asset, buy_asset, sell_amount| {
            let owner = account(&e, n, &assets);
            Intent {
                recipient: owner.clone(),
                owner,
                sell_asset,
                buy_asset,
                sell_amount,
                min_output: 1,
                max_fee_bps: 5,
                valid_from: 100,
                deadline: 220,
                salt: BytesN::from_array(&e, &[n; 32]),
            }
        };
        let a = make(1, c.usdc.clone(), c.eurc.clone(), 106_465_000_000);
        let b = make(2, c.eurc.clone(), c.usdc.clone(), 100_000_000_000);
        let p = ClearingParams {
            price_num: 21293,
            price_den: 20000,
            fee_bps: 5,
            benchmark_hash: BytesN::from_array(&e, &[9; 32]),
        };
        Self {
            e,
            c,
            contract,
            a,
            b,
            p,
        }
    }
    fn client(&self) -> CrossFlowSettlementClient<'_> {
        CrossFlowSettlementClient::new(&self.e, &self.contract)
    }
    fn error(&self, err: Error) {
        assert_eq!(
            self.client().try_settle(&self.a, &self.b, &self.p),
            Err(Ok(err))
        )
    }
    fn balance(&self, asset: &Address, who: &Address) -> i128 {
        token::Client::new(&self.e, asset).balance(who)
    }
    fn state(&self, i: &Intent) -> Option<IntentState> {
        self.client().intent_state(&self.client().intent_id(i))
    }
    fn ttl(&self, i: &Intent) -> u32 {
        let k = Key::Intent(self.client().intent_id(i));
        self.e
            .as_contract(&self.contract, || self.e.storage().temporary().get_ttl(&k))
    }
    // SDK mock_auths installs a contract at each mock address. G accounts must
    // instead supply signatures to the host. Build the tree with the same MockAuth API.
    fn auth(&self, first: bool, wrong_amount: bool) -> xdr::SorobanAuthorizationEntry {
        let (i, other, n) = if first {
            (&self.a, &self.b, 1)
        } else {
            (&self.b, &self.a, 2)
        };
        let (net, fee) = split(i.sell_amount, self.p.fee_bps).unwrap();
        let transfer = |to: &Address, amount: i128| MockAuthInvoke {
            contract: &i.sell_asset,
            fn_name: "transfer",
            args: (&i.owner, to, amount).into_val(&self.e),
            sub_invokes: &[],
        };
        let children = [
            transfer(&other.owner, net + i128::from(wrong_amount)),
            transfer(&self.c.fee_recipient, fee),
        ];
        let root = MockAuthInvoke {
            contract: &self.contract,
            fn_name: "settle",
            args: (&self.a, &self.b, &self.p).into_val(&self.e),
            sub_invokes: &children[..if fee == 0 { 1 } else { 2 }],
        };
        let mock = MockAuth {
            address: &i.owner,
            invoke: &root,
        };
        let mut entry: xdr::SorobanAuthorizationEntry = mock.into();
        let xdr::SorobanCredentials::Address(mut cred) = entry.credentials else {
            panic!()
        };
        cred.signature_expiration_ledger = 220;
        let payload = xdr::HashIdPreimage::SorobanAuthorizationWithAddress(
            xdr::HashIdPreimageSorobanAuthorizationWithAddress {
                network_id: xdr::Hash(self.e.ledger().network_id().to_array()),
                nonce: cred.nonce,
                signature_expiration_ledger: 220,
                address: cred.address.clone(),
                invocation: entry.root_invocation.clone(),
            },
        );
        let digest = Sha256::digest(payload.to_xdr(xdr::Limits::none()).unwrap());
        let key = SigningKey::from_bytes(&[n; 32]);
        let pk = BytesN::from_array(&self.e, &key.verifying_key().to_bytes());
        let sig = BytesN::from_array(&self.e, &key.sign(&digest).to_bytes());
        let signature = soroban_sdk::map![
            &self.e,
            (
                Symbol::new(&self.e, "public_key"),
                soroban_sdk::Bytes::from(pk)
            ),
            (
                Symbol::new(&self.e, "signature"),
                soroban_sdk::Bytes::from(sig)
            )
        ];
        cred.signature = soroban_sdk::vec![&self.e, signature].try_into().unwrap();
        entry.credentials = xdr::SorobanCredentials::AddressV2(cred);
        entry
    }
}

#[test]
fn exact_signed_trees_and_conservation() {
    let f = Fixture::new();
    let client = f.client();
    assert_eq!(client.get_config(), f.c);
    let auth = [f.auth(true, false), f.auth(false, false)];
    let r = client.set_auths(&auth).settle(&f.a, &f.b, &f.p);
    assert_eq!(
        (r.usdc_received, r.eurc_received),
        (106_411_767_500, 99_950_000_000)
    );
    assert_eq!((r.usdc_fee, r.eurc_fee), (53_232_500, 50_000_000));
    for (seller, buyer, net, fee) in [
        (&f.a, &f.b, r.usdc_received, r.usdc_fee),
        (&f.b, &f.a, r.eurc_received, r.eurc_fee),
    ] {
        let asset = &seller.sell_asset;
        assert_eq!(f.balance(asset, &buyer.owner), net);
        assert_eq!(
            f.balance(asset, &seller.owner),
            1_000_000_000_000 - net - fee
        );
        assert_eq!(f.balance(asset, &f.c.fee_recipient), fee);
        assert_eq!(f.balance(asset, &f.contract), 0);
        assert_eq!(f.state(seller), Some(IntentState::Filled));
        assert!(f.ttl(seller) >= 121);
    }
    f.error(Error::AlreadyFilled);
    assert_eq!(
        client.try_cancel_intent(&f.b),
        Err(Ok(Error::AlreadyFilled))
    );
}

#[test]
fn signed_tree_rejects_missing_signer_wrong_child_and_changed_root() {
    let mut f = Fixture::new();
    let auth = [f.auth(true, false), f.auth(false, false)];
    let c = f.client();
    assert!(c
        .set_auths(&auth[..1])
        .try_settle(&f.a, &f.b, &f.p)
        .is_err());
    assert!(c
        .set_auths(&[f.auth(true, false), f.auth(false, true)])
        .try_settle(&f.a, &f.b, &f.p)
        .is_err());
    f.p.benchmark_hash = BytesN::from_array(&f.e, &[8; 32]);
    assert!(f
        .client()
        .set_auths(&auth)
        .try_settle(&f.a, &f.b, &f.p)
        .is_err());
    assert_eq!(f.state(&f.a), None);
    assert_eq!(f.state(&f.b), None);
    assert_eq!(f.balance(&f.c.usdc, &f.b.owner), 0);
}

#[test]
fn schema_price_and_policy_errors() {
    let mut f = Fixture::new();
    let a = f.a.clone();
    let p = f.p.clone();
    f.a.sell_asset = f.c.eurc.clone();
    f.error(Error::InvalidMarket);
    assert_eq!(
        f.client().try_cancel_intent(&f.a),
        Err(Ok(Error::InvalidMarket))
    );
    f.a = a.clone();
    assert_eq!(
        f.client().try_settle(&f.b, &f.a, &p),
        Err(Ok(Error::InvalidMarket))
    );
    for owner in [&f.b.owner, &f.c.fee_recipient, &f.contract] {
        f.a.owner = owner.clone();
        f.error(Error::InvalidOwner);
    }
    f.a = a.clone();
    f.a.recipient = f.b.owner.clone();
    f.error(Error::InvalidRecipient);
    for bad in [i128::MIN, -1, 0, i64::MAX as i128 + 1, i128::MAX] {
        f.a = a.clone();
        f.a.sell_amount = bad;
        f.error(Error::InvalidAmount);
        f.a = a.clone();
        f.a.min_output = bad;
        f.error(Error::InvalidAmount);
    }
    f.a = a.clone();
    for (num, den) in [
        (0, 1),
        (1, -1),
        (42586, 40000),
        (21294, 20000),
        (i128::MAX, 1),
    ] {
        f.p.price_num = num;
        f.p.price_den = den;
        f.error(Error::InvalidPrice);
    }
    f.p = p.clone();
    f.p.benchmark_hash = BytesN::from_array(&f.e, &[0; 32]);
    f.error(Error::InvalidBenchmark);
    f.p = p;
    f.p.fee_bps = 6;
    f.a.max_fee_bps = 6;
    f.b.max_fee_bps = 6;
    f.error(Error::FeeExceeded);
    f.p.fee_bps = 5;
    f.b.max_fee_bps = 4;
    f.error(Error::FeeExceeded);
    f.b.max_fee_bps = 5;
    f.a.max_fee_bps = 4;
    f.error(Error::FeeExceeded);
    f.a = a.clone();
    f.a.min_output = f.b.sell_amount;
    f.error(Error::MinOutputViolation);
    f.a = a;
    f.b.min_output = f.a.sell_amount;
    f.error(Error::MinOutputViolation);
    assert_eq!(f.state(&f.a), None);
}

#[test]
fn immutable_configuration() {
    let f = Fixture::new();
    for change in 0..7 {
        let mut c = f.c.clone();
        match change {
            0 => c.version = 0,
            1 => c.max_window_ledgers = 121,
            2 => c.max_horizon_ledgers = 17281,
            3 => c.max_protocol_fee_bps = 6,
            4 => c.eurc = c.usdc.clone(),
            5 => c.admin = c.fee_recipient.clone(),
            _ => c.usdc = f.contract.clone(),
        }
        assert_eq!(check_config(&c), Err(Error::InvalidConfig));
    }
}

#[test]
fn deadline_is_inclusive_and_markers_survive_both_deadlines() {
    for ledger in [219, 220, 221] {
        let mut f = Fixture::new();
        f.b.valid_from = 110;
        f.b.deadline = 230;
        f.e.ledger().set_sequence_number(ledger);
        if ledger == 221 {
            f.error(Error::Expired);
            assert_eq!(f.client().try_cancel_intent(&f.a), Err(Ok(Error::Expired)));
            continue;
        }
        f.p.fee_bps = 0;
        let r = f
            .client()
            .set_auths(&[f.auth(true, false), f.auth(false, false)])
            .settle(&f.a, &f.b, &f.p);
        assert_eq!((r.usdc_fee, r.eurc_fee), (0, 0));
        assert_eq!(r.ledger, ledger);
        assert!(f.ttl(&f.a) > 220 - ledger);
        assert!(f.ttl(&f.b) > 230 - ledger);
        f.e.ledger().set_sequence_number(221);
        assert_eq!(f.state(&f.a), Some(IntentState::Filled));
        f.error(Error::Expired);
    }
}

#[test]
fn window_horizon_and_network_ttl_apply_to_both_paths() {
    let mut f = Fixture::new();
    for (start, end) in [(101, 100), (100, 221), (17381, 17381)] {
        f.a.valid_from = start;
        f.a.deadline = end;
        f.error(Error::InvalidWindow);
        assert_eq!(
            f.client().try_cancel_intent(&f.a),
            Err(Ok(Error::InvalidWindow))
        );
    }
    f.a.valid_from = 17380;
    f.a.deadline = 17380;
    f.error(Error::NotYetValid);
    f.e.ledger().set_max_entry_ttl(17280);
    f.error(Error::InsufficientReplayTTL);
    assert_eq!(
        f.client().try_cancel_intent(&f.a),
        Err(Ok(Error::InsufficientReplayTTL))
    );
    f.e.ledger().set_max_entry_ttl(17281);
    f.client().mock_all_auths().cancel_intent(&f.a);
    assert_eq!(f.ttl(&f.a), 17281);
    f.e.ledger().set_sequence_number(17381);
    assert_eq!(f.state(&f.a), Some(IntentState::Cancelled));
    f.error(Error::Expired);
}

#[test]
fn both_directions_can_cancel_while_paused_before_start() {
    for reverse in [false, true] {
        let mut f = Fixture::new();
        f.a.valid_from = 110;
        f.b.valid_from = 110;
        let target = if reverse { &f.b } else { &f.a };
        let client = f.client();
        assert!(client.set_auths(&[]).try_set_paused(&true).is_err());
        assert!(!client.is_paused());
        assert!(client.set_auths(&[]).try_cancel_intent(target).is_err());
        client.mock_all_auths().set_paused(&true);
        assert!(client.is_paused());
        f.error(Error::Paused);
        client.mock_all_auths().cancel_intent(target);
        assert_eq!(f.state(target), Some(IntentState::Cancelled));
        assert_eq!(
            client.try_cancel_intent(target),
            Err(Ok(Error::AlreadyCancelled))
        );
        assert!(client.set_auths(&[]).try_set_paused(&false).is_err());
        client.mock_all_auths().set_paused(&false);
        f.e.ledger().set_sequence_number(220);
        f.error(Error::Cancelled);
        assert!(f.ttl(target) >= 1);
    }
}

#[test]
fn mock_auths_cannot_substitute_contract_signer_for_admin_or_owner() {
    let f = Fixture::new();
    let imposter = Address::generate(&f.e);
    let mock = MockAuth {
        address: &imposter,
        invoke: &MockAuthInvoke {
            contract: &f.contract,
            fn_name: "set_paused",
            args: (true,).into_val(&f.e),
            sub_invokes: &[],
        },
    };
    assert!(f
        .client()
        .mock_auths(&[mock])
        .try_set_paused(&true)
        .is_err());
    let cancel = MockAuth {
        address: &imposter,
        invoke: &MockAuthInvoke {
            contract: &f.contract,
            fn_name: "cancel_intent",
            args: (&f.a,).into_val(&f.e),
            sub_invokes: &[],
        },
    };
    assert!(f
        .client()
        .mock_auths(&[cancel])
        .try_cancel_intent(&f.a)
        .is_err());
    assert_eq!(f.state(&f.a), None);
    assert!(!f.client().is_paused());
}

#[test]
fn second_sac_failure_rolls_back_first_transfer_fees_and_markers() {
    let mut f = Fixture::new();
    f.b.sell_amount = 2_000_000_000_000;
    let g = gcd(f.a.sell_amount, f.b.sell_amount);
    f.p.price_num = f.a.sell_amount / g;
    f.p.price_den = f.b.sell_amount / g;
    let auth = [f.auth(true, false), f.auth(false, false)];
    assert!(f
        .client()
        .set_auths(&auth)
        .try_settle(&f.a, &f.b, &f.p)
        .is_err());
    assert_eq!(f.balance(&f.c.usdc, &f.a.owner), 1_000_000_000_000);
    assert_eq!(f.balance(&f.c.usdc, &f.b.owner), 0);
    assert_eq!(f.balance(&f.c.usdc, &f.c.fee_recipient), 0);
    assert_eq!(f.state(&f.a), None);
    assert_eq!(f.state(&f.b), None);
}

#[test]
fn overflow_is_explicit() {
    assert_eq!(split(i128::MAX, 5), Err(Error::ArithmeticOverflow));
    assert_eq!(
        split(i64::MAX as i128, 5).unwrap().1,
        i64::MAX as i128 / 2000
    );
    let mut f = Fixture::new();
    f.a.valid_from = u32::MAX;
    f.a.deadline = u32::MAX;
    f.e.ledger().set_min_persistent_entry_ttl(10);
    f.e.ledger().set_max_entry_ttl(100);
    f.e.ledger().set_sequence_number(u32::MAX - 100);
    f.error(Error::ArithmeticOverflow);
    assert_eq!(
        f.client().try_cancel_intent(&f.a),
        Err(Ok(Error::ArithmeticOverflow))
    );
}

#[test]
fn cancel_at_deadline_and_intent_domain() {
    let mut f = Fixture::new();
    let original = f.client().intent_id(&f.a);
    let other = f.e.register(CrossFlowSettlement, (f.c.clone(),));
    assert_ne!(
        CrossFlowSettlementClient::new(&f.e, &other).intent_id(&f.a),
        original
    );
    f.a.deadline -= 1;
    assert_ne!(original, f.client().intent_id(&f.a));
    f.e.ledger().set_sequence_number(219);
    f.client().mock_all_auths().cancel_intent(&f.a);
    assert_eq!(f.state(&f.a), Some(IntentState::Cancelled));
    assert_eq!(f.client().intent_state(&original), None);
}

proptest! {
 #[test]
 fn reduced_price_and_exact_per_side_conservation(x in 1i128..=i64::MAX as i128,y in 1i128..=i64::MAX as i128,bps in 0u32..=5){
 let g=gcd(x,y);
 prop_assert_eq!(gcd(x/g,y/g),1);
 prop_assert_eq!(x*(y/g),y*(x/g));
 for gross in [x,y]{
 let (net,fee)=split(gross,bps).unwrap();
 prop_assert_eq!(net+fee,gross);
 prop_assert_eq!(fee,gross*i128::from(bps)/10000);
 prop_assert!(net>0);
 }
 }
 #[test]
 fn invalid_amounts_never_enter_arithmetic(n in any::<i128>()){
 prop_assert_eq!(valid(n),i64::try_from(n).is_ok()&&n>0);
 }
}
