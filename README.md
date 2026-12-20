# CrossFlow

Two treasuries exchange opposing USDC and EURC flows in a single Stellar transaction. Each signs the complete settlement and its own debit. A relayer pays the network fee.

**Testnet only for execution.** Mainnet is read-only. Experimental software, unaudited.

**V1 is a two-party, fill-or-kill cross.** Treasury A sold 10.6500000 USDC for Treasury B’s 10.0000000 EURC on Stellar Testnet. Both kept 0.0000000 XLM. The contract transfers the two assets directly or aborts the entire exchange. There are no partial fills, pooled deposits or automatic trades on external venues.

Work began from scratch on 20 December 2026 within the 14–29 December Full Orbit work window. [Live demo](https://crossflow-beryl.vercel.app) · [Clearing desk](https://crossflow-beryl.vercel.app/app) · [MIT license](LICENSE) · [Submission guide](docs/SUBMISSION-GUIDE.md)

## How to run in 2 minutes

Use Node 24 and pnpm 11.24.0 from this directory.

```sh
pnpm install --frozen-lockfile && pnpm dev
```

Open http://localhost:5173. In a second terminal run `pnpm verify` for a read-only Testnet RPC check. Compare the five routes in **Market Evidence**, inspect the authorization trees in **Settle**, then open **Receipts** and **Security Proofs** to check the successful exchange and the two rejected calls.

The coordinator listens on 127.0.0.1:8787. The market, recorded walkthrough, receipts and security proofs work without a wallet or coordinator. The two Horizon checks and RPC fallback need internet access. For an independent static build use `pnpm build` and serve `apps/web/dist`. Vercel settings in `vercel.json` use the repository root and hash navigation.

The [five-venue benchmark](evidence/benchmarks/mainnet-2026-12-20T17-33-42-763Z.json) contains 30 indicative quotes and a 1.06502411002777 DEX reference. At 50K, the best EURC to USDC and USDC to EURC shortfalls were 1,194.91 and 180.43 bps respectively. These deviations measure indicative quotes. No Mainnet trade occurred. The simulator holds the residual quote rate constant and assumes the matched portion clears at reference. Actual clearing uses only the amounts the two owners sign. The signed receipt commits to this exact file with SHA-256 `db145e8451c5325fafd6e9b2430eeb3a5784564b225f2d7fe6bd77d66aceb242`. The agreed price was 213 / 200, or 1.065 USDC per EURC. The contract checks the signed commitment and never calls an oracle to set the price.

### Testnet signing

Use separate funded Testnet G-accounts with both authorized Circle trustlines. The recorded addresses support inspection only. On Settle, enter both accounts and amounts, check each balance and create a match. Use the private A and B links in separate wallets. The URL fragment contains a temporary bearer token. Anyone with a link can retrieve that side’s unsigned entry. Each owner should check both addresses, amounts and deadline before signing. Both signatures must verify before either side can submit. A returned hash indicates submission, not confirmation. Follow its Horizon link.

Configure the local coordinator using an ignored root `.env`. Set `PORT` to change the listener and `VITE_COORDINATOR_URL` to change the browser endpoint. Static production defaults to standalone. Set `WEB_ORIGIN` for a different browser origin. Only supply a dedicated, funded Testnet `RELAYER_SECRET` to the server when enabling submission. With no key the desk simulates using the archived public source. It never reads the harness key file. Keep the coordinator local. The in-memory demo has no production rate control or durable queue. The fee ceiling is 0.1 XLM per submission. A relayer can withhold a transaction and Testnet RPC history can expire.

### HTTP interface

Amounts in JSON are **positive base-unit strings** (10,000,000 per token). Use `Content-Type: application/json` on requests with a body.

| Method and path | Request or result |
|---|---|
| GET /v1/health · /v1/config | Network, mode and pinned configuration |
| GET /v1/benchmarks/latest · /v1/evidence | Snapshot and SHA-256, or deployment, success and reverts |
| POST /v1/preflight | `{address,sell,amount?,minimum?}` with USDC or EURC, or `{accounts:[…]}` for up to two |
| POST /v1/matches | `{a,b,usdc,eurc}` returns terms, id and tokens.a / tokens.b |
| GET /v1/matches/:id | Public terms and signature status. Bearer token adds side and unsigned entry |
| POST /v1/matches/:id/signatures | Side bearer token and `{signedEntry}` containing base64 V2 entry XDR. SEP-43 signs the authorization preimage, then the SDK wraps the signature |
| POST /v1/matches/:id/submit | Either side bearer token and `{}`. Enforcing simulation precedes source signing |
| POST /v1/intents/cancel-prep | Side bearer token and `{id}`. Returns unsigned cancellation for that match side only |

Matches time out after five minutes or on coordinator restart. Authorization expires on-chain at the independent 120-ledger deadline. Resetting the UI does not cancel an intent. Preparation alone does not broadcast cancellation.

Run `pnpm typecheck && pnpm test && pnpm build` for the workspaces. Tests compare embedded files byte-for-byte and re-decode both displayed authorization trees.

## Verify the archived run

With Node 24.22.3 and pnpm 11.24.0, run from the repository root.

```sh
pnpm install --frozen-lockfile && pnpm verify
pnpm verify --offline
(cd evidence/benchmarks && sha256sum -c *.sha256)
```

Both commands check the envelope hashes, relayer signatures, both user V2 signatures, SAC events, receipt, snapshot digest, recorded balances and failed transaction diagnostics. The default command also checks the Testnet RPC records while retained. It compares ledger changes without depending on their serialization order and omits node-local timing metrics. Account snapshots are Horizon observations. The public RPC can prune historical transactions.

## Protocol 30 Testnet evidence

Contract `CDWDX5V4A3G4MB7NM3KPDRNFKXE53ULNIOTMKPBJBZ3T6FPABECTLOGB` uses the two Circle Testnet SACs. [Configuration and deployment](evidence/testnet/deployment-6352771.json) · [Interface and errors](docs/INTERFACES.md).

| Operation | Transaction |
|---|---|
| Friendbot funding | [2196703f62033881bb2cdc082c74fa70d6f01c61c31280ed924866ff8bb73d87](https://horizon-testnet.stellar.org/transactions/2196703f62033881bb2cdc082c74fa70d6f01c61c31280ed924866ff8bb73d87) |
| [Create, sponsor, trust and acquire](evidence/testnet/setup-6352730.json) | [88a46de875535e11539fa2969244a21d08cfdb1ffe45266d0b10951d37a9ff8c](https://horizon-testnet.stellar.org/transactions/88a46de875535e11539fa2969244a21d08cfdb1ffe45266d0b10951d37a9ff8c) |
| WASM upload | [f253f982ef0bc0bbcb78ce19adc9a305ca6fc127397637137293e58e4170a9b9](https://horizon-testnet.stellar.org/transactions/f253f982ef0bc0bbcb78ce19adc9a305ca6fc127397637137293e58e4170a9b9) |
| Deploy | [c2ac5637672a2d7a1808a9c295396335bd515729909d3c5451b749a09bf3057a](https://horizon-testnet.stellar.org/transactions/c2ac5637672a2d7a1808a9c295396335bd515729909d3c5451b749a09bf3057a) |
| [InvalidBenchmark #18](evidence/testnet/InvalidBenchmark-6353050.json) | [f97800f393a1b3d73f449b9e6fe8a7046eea02f3e3eecb1ece3af0d865c38133](https://horizon-testnet.stellar.org/transactions/f97800f393a1b3d73f449b9e6fe8a7046eea02f3e3eecb1ece3af0d865c38133) |
| [Atomic settlement](evidence/testnet/settled-6353051.json) | [d88efa6f2e7b66420f6b0110a7e72631417ca6f356e1f86ce7d2b58eb93ef0c0](https://horizon-testnet.stellar.org/transactions/d88efa6f2e7b66420f6b0110a7e72631417ca6f356e1f86ce7d2b58eb93ef0c0) |
| [AlreadyFilled #9](evidence/testnet/AlreadyFilled-6353052.json) | [7c4bf0a0e363319a9810ecceb714b33f813fc875a553c6d5d2442f62ee6f68dc](https://horizon-testnet.stellar.org/transactions/7c4bf0a0e363319a9810ecceb714b33f813fc875a553c6d5d2442f62ee6f68dc) |

At ledger 6353051 the deployed contract charged 0 bps. Each treasury had four sponsored reserves and kept sequence `27284767590318080`. The relayer paid 0.0040644 XLM for the successful call. Each failed transaction also incurred a separate relayer fee.

| Treasury | USDC before → after | EURC before → after | XLM before → after |
|---|---|---|---|
| A | 22.0040010 → 11.3540010 | 0.0000050 → 10.0000050 | 0.0000000 → 0.0000000 |
| B | 0.0000053 → 10.6500053 | 20.0000074 → 10.0000074 | 0.0000000 → 0.0000000 |

The [first run](evidence/testnet/settled-6352782.json) remains archived. B received a further 20 Testnet EURC before this run. One harness controlled both keypairs and signed the two V2 entries with SDK 17.5.0 `authorizeEntry`. This emulated two owners. The browser SEP-43 flow has yet to be tested end to end with two independent wallet extensions. Commercial liquidity and realized savings remain unproven.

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

Run `pnpm benchmark`. The [archived snapshot](evidence/benchmarks/mainnet-2026-12-20T17-33-42-763Z.json) compares 1k, 10k and 50k exact inputs in both directions. Cost in bps is (reference output minus quoted output) / reference output × 10,000, truncated toward zero at two decimal places. Negative cost means the quote exceeds the reference. Reference output uses integer division and the Reflector Stellar EURC/USDC feed. Observations older than ten minutes or dated in the future are flagged. Quotes are indicative, exclude network fees and may come from different ledgers.

| Input | SDEX | Aquarius | Aquarius Split | Soroswap Direct | Soroswap Full Aggregator |
|---|---:|---:|---:|---:|---:|
| 1k USDC | -6.21 | 13.04 | 13.04 | 63.43 | 3.79 |
| 10k USDC | 5.25 | 55.07 | 46.47 | 381.84 | 15.23 |
| 50k USDC | 347.32 | 4702.00 | 180.43 | 1580.89 | 352.65 |
| 1k EURC | 16.27 | 36.59 | 35.63 | 72.27 | 26.26 |
| 10k EURC | 92.62 | 81.30 | 81.30 | 410.19 | 101.92 |
| 50k EURC | 7223.67 | 6492.70 | 6373.93 | 1670.33 | 1194.91 |

The optional [Soroswap Full Aggregator](https://docs.soroswap.finance/api-reference/quote/quote) adapter activates when SOROSWAP_API_KEY is in the process environment. To use an ignored local .env file run `node --env-file=.env scripts/benchmark/collect.ts`. The signed 17:33 UTC capture includes authenticated aggregator quotes. Running the collector creates a separate file and leaves the signed snapshot unchanged. Aggregator routes may overlap SDEX and other venues. One observation cannot establish recurring savings.

### Reflector contracts

Only the Mainnet Stellar DEX feed supplied the reference at ledger 66099328. The remaining addresses are read-only identifiers in [protocol configuration](packages/protocol/src/index.ts).

| Network | Feed | Contract |
|---|---|---|
| Mainnet | Stellar DEX | `CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M` |
| Mainnet | Fiat FX | `CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC` |
| Testnet | Stellar DEX | `CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP` |
| Testnet | Fiat FX | `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W` |

## Reproduce with fresh Testnet accounts

For a new checkout after the build, run these once in order. This submits transactions, including two intentional failures that charge the relayer. The harness uses dedicated Testnet-only identities in an ignored, mode-0600 local file. Never reuse them or fund them on Mainnet.

```sh
pnpm run setup:testnet
pnpm run deploy:testnet
# Check the new balances first. Top up A with Testnet USDC and B with Testnet EURC as needed.
pnpm testnet
pnpm verify --latest
```

Setup depends on Friendbot and available SDEX routes. The deployment uses the optimized CLI artifact. The proof defaults to 10.6500000 USDC and 10.0000000 EURC and binds the pinned five-route file. To choose smaller amounts, set both `USDC_UNITS` and `EURC_UNITS` as positive integer base units. The harness reduces their ratio and keeps fees at zero. Each run consumes Testnet balances. Use `--latest` after a complete new run to check the newest files. The default verifier stays pinned to the submission evidence.
