#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, xdr::ToXdr, Address,
    BytesN, Env, Executable, Symbol,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketConfig {
    pub max_horizon_ledgers: u32,
    pub usdc: Address,
    pub eurc: Address,
    pub admin: Address,
    pub fee_recipient: Address,
    pub max_protocol_fee_bps: u32,
    pub max_window_ledgers: u32,
    pub version: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Intent {
    pub owner: Address,
    pub recipient: Address,
    pub sell_asset: Address,
    pub buy_asset: Address,
    pub sell_amount: i128,
    pub min_output: i128,
    pub max_fee_bps: u32,
    pub valid_from: u32,
    pub deadline: u32,
    pub salt: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClearingParams {
    pub price_num: i128,
    pub price_den: i128,
    pub fee_bps: u32,
    pub benchmark_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SettlementReceipt {
    pub version: u32,
    pub settlement_id: BytesN<32>,
    pub intent_a_id: BytesN<32>,
    pub intent_b_id: BytesN<32>,
    pub owner_a: Address,
    pub owner_b: Address,
    pub usdc_sold: i128,
    pub eurc_sold: i128,
    pub usdc_received: i128,
    pub eurc_received: i128,
    pub usdc_fee: i128,
    pub eurc_fee: i128,
    pub price_num: i128,
    pub price_den: i128,
    pub fee_bps: u32,
    pub benchmark_hash: BytesN<32>,
    pub ledger: u32,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum IntentState {
    Filled,
    Cancelled,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Paused = 1,
    InvalidMarket = 2,
    InvalidOwner = 3,
    InvalidRecipient = 4,
    InvalidAmount = 5,
    InvalidWindow = 6,
    NotYetValid = 7,
    Expired = 8,
    AlreadyFilled = 9,
    Cancelled = 10,
    InvalidPrice = 11,
    FeeExceeded = 12,
    MinOutputViolation = 13,
    ArithmeticOverflow = 14,
    InsufficientReplayTTL = 15,
    InvalidConfig = 16,
    AlreadyCancelled = 17,
    InvalidBenchmark = 18,
}

#[contracttype]
enum Key {
    Config,
    Paused,
    Intent(BytesN<32>),
}

#[contractevent(topics=["settled"],data_format="single-value")]
struct Settled {
    #[topic]
    settlement_id: BytesN<32>,
    receipt: SettlementReceipt,
}
#[contractevent]
struct Cancelled {
    #[topic]
    intent_id: BytesN<32>,
    owner: Address,
    deadline: u32,
    ledger: u32,
}
#[contractevent]
struct Paused {
    #[topic]
    admin: Address,
    paused: bool,
    ledger: u32,
}

#[contract]
pub struct CrossFlowSettlement;

fn check_config(c: &MarketConfig) -> Result<(), Error> {
    if c.version != 1
        || c.usdc == c.eurc
        || c.admin == c.fee_recipient
        || c.max_protocol_fee_bps > 5
        || c.max_window_ledgers != 120
        || c.max_horizon_ledgers != 17_280
        || c.usdc.executable() != Some(Executable::StellarAsset)
        || c.eurc.executable() != Some(Executable::StellarAsset)
        || c.admin.executable() != Some(Executable::Account)
        || c.fee_recipient.executable() != Some(Executable::Account)
    {
        return Err(Error::InvalidConfig);
    }
    Ok(())
}

fn id(e: &Env, i: &Intent) -> BytesN<32> {
    let preimage = (
        Symbol::new(e, "CF_INTENT_V1"),
        e.ledger().network_id(),
        e.current_contract_address(),
        i.clone(),
    );
    e.crypto().sha256(&preimage.to_xdr(e)).into()
}

fn valid(n: i128) -> bool {
    (1..=i64::MAX as i128).contains(&n)
}

struct Marker {
    key: Key,
    ttl: u32,
}
impl Marker {
    fn write(&self, e: &Env, state: IntentState) {
        let temp = e.storage().temporary();
        temp.set(&self.key, &state);
        temp.extend_ttl(&self.key, self.ttl, self.ttl);
    }
}

enum Action {
    SettleA,
    SettleB,
    Cancel,
}

fn validate(
    e: &Env,
    c: &MarketConfig,
    i: &Intent,
    action: Action,
) -> Result<(BytesN<32>, Marker), Error> {
    let forward = i.sell_asset == c.usdc && i.buy_asset == c.eurc;
    let reverse = i.sell_asset == c.eurc && i.buy_asset == c.usdc;
    let cancelling = matches!(action, Action::Cancel);
    if !match action {
        Action::SettleA => forward,
        Action::SettleB => reverse,
        Action::Cancel => forward || reverse,
    } {
        return Err(Error::InvalidMarket);
    }
    if i.owner == c.fee_recipient || i.owner.executable() != Some(Executable::Account) {
        return Err(Error::InvalidOwner);
    }
    if i.owner != i.recipient {
        return Err(Error::InvalidRecipient);
    }
    if !valid(i.sell_amount) || !valid(i.min_output) {
        return Err(Error::InvalidAmount);
    }
    let l = e.ledger().sequence();
    if i.deadline
        .checked_sub(i.valid_from)
        .ok_or(Error::InvalidWindow)?
        > c.max_window_ledgers
    {
        return Err(Error::InvalidWindow);
    }
    let remaining = i.deadline.checked_sub(l).ok_or(Error::Expired)?;
    if remaining > c.max_horizon_ledgers {
        return Err(Error::InvalidWindow);
    }
    let ttl = remaining.checked_add(1).ok_or(Error::ArithmeticOverflow)?;
    // Both the network limit and the absolute live-until ledger must fit.
    i.deadline.checked_add(1).ok_or(Error::ArithmeticOverflow)?;
    if ttl > e.storage().max_ttl() {
        return Err(Error::InsufficientReplayTTL);
    }
    if !cancelling && l < i.valid_from {
        return Err(Error::NotYetValid);
    }
    let hash = id(e, i);
    let key = Key::Intent(hash.clone());
    match e.storage().temporary().get(&key) {
        Some(IntentState::Filled) => Err(Error::AlreadyFilled),
        Some(IntentState::Cancelled) if cancelling => Err(Error::AlreadyCancelled),
        Some(IntentState::Cancelled) => Err(Error::Cancelled),
        None => Ok((hash, Marker { key, ttl })),
    }
}

fn gcd(mut x: i128, mut y: i128) -> i128 {
    while y != 0 {
        (x, y) = (y, x % y)
    }
    x
}

fn split(gross: i128, bps: u32) -> Result<(i128, i128), Error> {
    let fee = gross
        .checked_mul(i128::from(bps))
        .ok_or(Error::ArithmeticOverflow)?
        / 10_000;
    Ok((
        gross.checked_sub(fee).ok_or(Error::ArithmeticOverflow)?,
        fee,
    ))
}

fn pay(e: &Env, i: &Intent, to: &Address, collector: &Address, net: i128, fee: i128) {
    let sac = token::Client::new(e, &i.sell_asset);
    sac.transfer(&i.owner, to, &net);
    if fee > 0 {
        sac.transfer(&i.owner, collector, &fee)
    }
}

#[contractimpl]
impl CrossFlowSettlement {
    pub fn __constructor(env: Env, config: MarketConfig) -> Result<(), Error> {
        check_config(&config)?;
        env.storage().instance().set(&Key::Config, &config);
        Ok(())
    }
    pub fn get_config(env: Env) -> MarketConfig {
        env.storage().instance().get(&Key::Config).unwrap()
    }
    pub fn is_paused(env: Env) -> bool {
        env.storage().instance().get(&Key::Paused).unwrap_or(false)
    }
    pub fn intent_id(env: Env, intent: Intent) -> BytesN<32> {
        id(&env, &intent)
    }
    pub fn intent_state(env: Env, id: BytesN<32>) -> Option<IntentState> {
        env.storage().temporary().get(&Key::Intent(id))
    }

    pub fn set_paused(env: Env, paused: bool) -> Result<(), Error> {
        let admin = Self::get_config(env.clone()).admin;
        admin.require_auth();
        env.storage().instance().set(&Key::Paused, &paused);
        Paused {
            admin,
            paused,
            ledger: env.ledger().sequence(),
        }
        .publish(&env);
        Ok(())
    }
    pub fn cancel_intent(env: Env, intent: Intent) -> Result<(), Error> {
        let config = Self::get_config(env.clone());
        let (intent_id, marker) = validate(&env, &config, &intent, Action::Cancel)?;
        intent.owner.require_auth();
        marker.write(&env, IntentState::Cancelled);
        Cancelled {
            intent_id,
            owner: intent.owner,
            deadline: intent.deadline,
            ledger: env.ledger().sequence(),
        }
        .publish(&env);
        Ok(())
    }
    pub fn settle(
        env: Env,
        a: Intent,
        b: Intent,
        params: ClearingParams,
    ) -> Result<SettlementReceipt, Error> {
        if Self::is_paused(env.clone()) {
            return Err(Error::Paused);
        }
        let c = Self::get_config(env.clone());
        if a.owner == b.owner {
            return Err(Error::InvalidOwner);
        }
        let (intent_a_id, ma) = validate(&env, &c, &a, Action::SettleA)?;
        let (intent_b_id, mb) = validate(&env, &c, &b, Action::SettleB)?;
        if params.benchmark_hash == BytesN::from_array(&env, &[0; 32]) {
            return Err(Error::InvalidBenchmark);
        }
        let (x, y) = (a.sell_amount, b.sell_amount);
        let g = gcd(x, y);
        // Equality with the reduced ratio implies both price bounds and exact clearing.
        if (params.price_num, params.price_den) != (x / g, y / g) {
            return Err(Error::InvalidPrice);
        }
        let f = params.fee_bps;
        if f > c.max_protocol_fee_bps || f > a.max_fee_bps || f > b.max_fee_bps {
            return Err(Error::FeeExceeded);
        }
        let (usdc_received, usdc_fee) = split(x, f)?;
        let (eurc_received, eurc_fee) = split(y, f)?;
        if eurc_received < a.min_output || usdc_received < b.min_output {
            return Err(Error::MinOutputViolation);
        }
        a.owner.require_auth();
        b.owner.require_auth();
        ma.write(&env, IntentState::Filled);
        mb.write(&env, IntentState::Filled);
        pay(
            &env,
            &a,
            &b.owner,
            &c.fee_recipient,
            usdc_received,
            usdc_fee,
        );
        pay(
            &env,
            &b,
            &a.owner,
            &c.fee_recipient,
            eurc_received,
            eurc_fee,
        );
        let preimage = (
            Symbol::new(&env, "CF_SETTLE_V1"),
            intent_a_id.clone(),
            intent_b_id.clone(),
            params.clone(),
        );
        let settlement_id: BytesN<32> = env.crypto().sha256(&preimage.to_xdr(&env)).into();
        let receipt = SettlementReceipt {
            version: c.version,
            settlement_id: settlement_id.clone(),
            intent_a_id,
            intent_b_id,
            owner_a: a.owner,
            owner_b: b.owner,
            usdc_sold: x,
            eurc_sold: y,
            usdc_received,
            eurc_received,
            usdc_fee,
            eurc_fee,
            price_num: params.price_num,
            price_den: params.price_den,
            fee_bps: f,
            benchmark_hash: params.benchmark_hash,
            ledger: env.ledger().sequence(),
            timestamp: env.ledger().timestamp(),
        };
        Settled {
            settlement_id,
            receipt: receipt.clone(),
        }
        .publish(&env);
        Ok(receipt)
    }
}

#[cfg(test)]
mod test;
