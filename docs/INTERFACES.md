# CrossFlow settlement V1

The public types and entrypoints live in [the contract](../contracts/settlement/src/lib.rs). The ABI uses Soroban maps with symbol keys sorted by field name. All amounts use seven decimal places. All times governing execution are ledger sequence numbers.

## Immutable configuration and authority

`__constructor(config: MarketConfig)` requires two distinct Stellar Asset Contracts, distinct existing G-account admin and fee recipient, version 1, a 120-ledger maximum window, a 17,280-ledger maximum horizon and a fee cap no higher than 5 bps per side. The deployer selects the pair. Clients must pin the deployment, network and SAC IDs. The [public deployment](../evidence/testnet/deployment-6352771.json) uses Circle Testnet USDC and EURC and locks its cap to zero. Sponsor is admin and Relayer is the unused fee recipient.

`get_config()` and `is_paused()` are public reads. Only the admin can call `set_paused(bool)`. It emits [paused, admin] with paused and ledger. Pausing blocks settlement. Owners can always cancel valid unfilled intents, including before their start ledger. There is no upgrade, custody, token approval or privileged payout method.

## Signed actions

`settle(a: Intent, b: Intent, params: ClearingParams) -> SettlementReceipt` accepts distinct existing G-account owners, each also the sole recipient of their order. Neither can be the fee recipient. A sells USDC for EURC and B sells EURC for USDC. A fresh 32-byte salt distinguishes otherwise identical intents. Each authorizes the entire root call and the exact child transfers debiting that owner. A relayer can withhold submission. It cannot change the signed terms. Signatures should expire at the earlier deadline. The contract independently enforces both deadlines.

For gross base units X and Y, sell amounts and minimum outputs are positive and at most i64::MAX. The only accepted USDC per EURC price is the reduced fraction (X / gcd(X,Y), Y / gcd(X,Y)). No principal rounding is necessary. Fees apply **per side**. The unsigned fee f cannot exceed either signed maximum or the immutable protocol cap.

```text
fee_usdc = floor(X * f / 10_000)
fee_eurc = floor(Y * f / 10_000)
A receives Y - fee_eurc >= a.min_output
B receives X - fee_usdc >= b.min_output
```

Both Filled markers precede direct transfers. A pays B then the fee recipient in USDC. B pays A then the fee recipient in EURC. Zero fee legs are omitted. Any failure reverts the entire invocation. The [settled, settlement_id] event carries the complete returned receipt, including both intent IDs, price, amounts, fees, benchmark hash, ledger and timestamp.

`cancel_intent(intent)` signs the complete intent in either direction. First inclusion wins the settlement/cancellation race. Cancellation emits [cancelled, intent_id] with owner, deadline and ledger.

## Identifiers and replay

`intent_id(intent)` hashes XDR of the SCVal tuple (symbol CF_INTENT_V1, network_id, current_contract_address, intent) with SHA-256. The receipt ID hashes (symbol CF_SETTLE_V1, intent_a_id, intent_b_id, params) the same way. The benchmark hash is SHA-256 over the exact UTF-8 snapshot file including its trailing LF. Both parties commit to those bytes. The contract only checks that the hash is nonzero. It cannot validate quote truth, availability or freshness.

Both entrypoints check deadline D, start S, and current ledger L using checked arithmetic.

- D >= S, D - S <= 120, D >= L, D - L <= 17,280.
- Required TTL is D - L + 1 and must fit the network maximum. Thus D - L <= max_ttl() - 1. D + 1 must fit u32.
- Settlement also requires S <= L. D is inclusive.
- Each temporary marker survives at least through its own D + 1. A longer existing TTL is retained. `intent_state(id)` returns Filled, Cancelled or None. After marker eviction the original intent is already expired. Instance and WASM TTL maintenance are separate operational responsibilities.

## Stable contract errors

| Code | Error | Condition |
|---|---|---|
| 1 | Paused | Settlement suspended |
| 2 | InvalidMarket | Wrong pair or settlement order |
| 3 | InvalidOwner | Same owner, fee recipient or absent/non-account owner |
| 4 | InvalidRecipient | Recipient differs from owner |
| 5 | InvalidAmount | Gross or minimum outside bounds |
| 6 | InvalidWindow | Reversed, too wide or too far ahead |
| 7 | NotYetValid | Settlement before start |
| 8 | Expired | Past deadline |
| 9 | AlreadyFilled | Filled marker exists |
| 10 | Cancelled | Attempt to settle a cancelled intent |
| 11 | InvalidPrice | Price differs from the exact reduced ratio |
| 12 | FeeExceeded | Fee exceeds a signed or market limit |
| 13 | MinOutputViolation | Either net output below minimum |
| 14 | ArithmeticOverflow | Checked arithmetic failed |
| 15 | InsufficientReplayTTL | Required coverage exceeds network maximum |
| 16 | InvalidConfig | Constructor invariants failed |
| 17 | AlreadyCancelled | Repeated cancellation |
| 18 | InvalidBenchmark | benchmark_hash equals 32 zero bytes |

Host authorization and SAC failures propagate independently. SDK mock_auths installs a mock contract at the signer address, which requires a C-address. Tests use it to reject substituted signers. For actual G-accounts the suite builds MockAuth invocation trees, signs V2 preimages with test-only Ed25519 identities and supplies them via set_auths. It exercises both successful and deliberately mismatched signed transfers.
