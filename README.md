# CrossFlow

Two treasuries exchange opposing USDC and EURC flows in a single Stellar transaction. Each signs the complete settlement and its own debit. A relayer pays the network fee.

F1 for SmtDcs/crossflow. **Testnet only for execution.** Mainnet is read-only. Experimental software, unaudited. The coordinator, shared protocol package and web app are reserved for a later phase.

## Verify the archived run

With Node 24.22.3 and pnpm 11.24.0, run from the repository root.

```sh
pnpm install --frozen-lockfile && pnpm verify
node scripts/testnet/verify.ts --live
(cd evidence/benchmarks && sha256sum -c *.sha256)
```

The offline command checks the envelope hashes, relayer signatures, both user V2 signatures, SAC events, receipt, snapshot digest, recorded balances and failed transaction diagnostics. The live option also checks the Testnet RPC records while retained. It compares ledger changes without depending on their serialization order and omits node-local timing metrics. Account snapshots are Horizon observations. The public RPC can prune historical transactions.

## Protocol 30 Testnet evidence

Contract `CDWDX5V4A3G4MB7NM3KPDRNFKXE53ULNIOTMKPBJBZ3T6FPABECTLOGB` uses the two Circle Testnet SACs. [Configuration and deployment](evidence/testnet/deployment-6352771.json) · [Interface and errors](docs/INTERFACES.md).

| Operation | Transaction |
|---|---|
| Friendbot funding | [2196703f62033881bb2cdc082c74fa70d6f01c61c31280ed924866ff8bb73d87](https://horizon-testnet.stellar.org/transactions/2196703f62033881bb2cdc082c74fa70d6f01c61c31280ed924866ff8bb73d87) |
| [Create, sponsor, trust and acquire](evidence/testnet/setup-6352730.json) | [88a46de875535e11539fa2969244a21d08cfdb1ffe45266d0b10951d37a9ff8c](https://horizon-testnet.stellar.org/transactions/88a46de875535e11539fa2969244a21d08cfdb1ffe45266d0b10951d37a9ff8c) |
| WASM upload | [f253f982ef0bc0bbcb78ce19adc9a305ca6fc127397637137293e58e4170a9b9](https://horizon-testnet.stellar.org/transactions/f253f982ef0bc0bbcb78ce19adc9a305ca6fc127397637137293e58e4170a9b9) |
| Deploy | [c2ac5637672a2d7a1808a9c295396335bd515729909d3c5451b749a09bf3057a](https://horizon-testnet.stellar.org/transactions/c2ac5637672a2d7a1808a9c295396335bd515729909d3c5451b749a09bf3057a) |
| [InvalidBenchmark #18](evidence/testnet/InvalidBenchmark-6352781.json) | [3d40fb9a1f5440db9c3e8ee154a259dad0f90bf5cb4cacd625b4b359a82a2615](https://horizon-testnet.stellar.org/transactions/3d40fb9a1f5440db9c3e8ee154a259dad0f90bf5cb4cacd625b4b359a82a2615) |
| [Atomic settlement](evidence/testnet/settled-6352782.json) | [177fc738842656a1a1c92160df8b69420487d479d41c52dded7bce0e48f21f99](https://horizon-testnet.stellar.org/transactions/177fc738842656a1a1c92160df8b69420487d479d41c52dded7bce0e48f21f99) |
| [AlreadyFilled #9](evidence/testnet/AlreadyFilled-6352783.json) | [3782b7720c47fe5f62dce095b66fb2dd2e3e8d923680073a52b4a2c0b062b457](https://horizon-testnet.stellar.org/transactions/3782b7720c47fe5f62dce095b66fb2dd2e3e8d923680073a52b4a2c0b062b457) |

Friendbot funded the sponsor. Testnet SDEX strict-send payments bought 22.0040063 USDC for 10 XLM and only 0.0000124 EURC for 100 XLM. The second route passed through USDC. No faucet interaction or replica assets were needed. The small settlement proves execution, with no claim about liquidity at commercial size.

Both accounts had four sponsored reserves. At ledger 6352782, A paid 0.0000053 USDC and B paid 0.0000050 EURC. Each kept 0.0000000 XLM and sequence 27284767590318080. The relayer paid 0.0040642 XLM. SDK 17.5.0 recorded two sorobanCredentialsAddressV2 entries. Each was validated and signed using authorizeEntry. The same Testnet harness controls both independent keypairs. Browser wallet support remains untested.

## Build and test

Rust 1.96.0, soroban-sdk 30.1.0 and the project-local [Stellar CLI 30.1.0 release](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0) were used. Linux x86_64 setup follows.

```sh
rustup target add wasm32v1-none
mkdir -p .tools/bin
curl -fsSL https://github.com/stellar/stellar-cli/releases/download/v30.1.0/stellar-cli-30.1.0-x86_64-unknown-linux-gnu.tar.gz -o .tools/cli.tgz
echo '3b63e324c205273d06bced9a629b8b797b39bd160c75badfc261cebf0fcba67b  .tools/cli.tgz' | sha256sum -c - && tar xzf .tools/cli.tgz -C .tools/bin stellar
.tools/bin/stellar contract build --locked
sha256sum target/wasm32v1-none/release/crossflow_settlement.wasm
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test --locked
pnpm check
gitleaks detect --source . --redact
```

Optimized WASM is 14,684 bytes. SHA-256 is `29ac7a3ceb77d835f9c010be02a8f221cd208b10de70862e46250e6e139b8820`.

## Capture market quotes

Run `pnpm benchmark`. The [archived snapshot](evidence/benchmarks/mainnet-2026-12-20T17-24-20-369Z.json) compares 1k, 10k and 50k exact inputs in both directions. Cost in bps is (reference output minus quoted output) / reference output × 10,000, truncated toward zero at two decimal places. Negative cost means the quote exceeds the reference. Reference output uses integer division and the Reflector Stellar EURC/USDC feed. Observations older than ten minutes or dated in the future are flagged. Quotes are indicative, exclude network fees and may come from different ledgers.

| Input | SDEX | Aquarius | Aquarius split | Soroswap direct |
|---|---:|---:|---:|---:|
| 1k USDC | -6.64 | 14.36 | 14.36 | 64.76 |
| 10k USDC | 5.07 | 56.38 | 47.79 | 383.13 |
| 50k USDC | 341.26 | 4702.71 | 181.73 | 1582.02 |
| 1k EURC | 14.94 | 35.27 | 34.31 | 70.94 |
| 10k EURC | 95.31 | 80.00 | 80.00 | 408.91 |
| 50k EURC | 7226.97 | 6495.67 | 6379.27 | 1669.22 |

The optional [Soroswap Full Aggregator](https://docs.soroswap.finance/api-reference/quote/quote) adapter activates when SOROSWAP_API_KEY is in the process environment. To use an ignored local .env file run `node --env-file=.env scripts/benchmark/collect.ts`. No key was available for this capture. Aggregator routes may overlap SDEX and other venues. One observation cannot establish recurring savings.

## Reproduce with fresh Testnet accounts

For a new checkout after the build, run these once in order. This submits transactions, including two intentional failures that charge the relayer. The harness uses dedicated Testnet-only identities in an ignored, mode-0600 local file. Never reuse them or fund them on Mainnet.

```sh
pnpm run setup:testnet
pnpm run deploy:testnet
pnpm benchmark
pnpm testnet
pnpm verify
```

Setup requires Friendbot and sufficient current SDEX routes. The deployment script uses the JS SDK with the optimized CLI artifact. The proof signs the two fixed demo amounts, binds the newest benchmark file, and records evidence under ledger-specific names. Repeat submissions consume Testnet balances. No server, frontend or external key service is required.
