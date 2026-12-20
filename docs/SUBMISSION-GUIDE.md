# CrossFlow submission copy

Replace the bracketed links after publication. Use the public repository root and a demo that opens without a wallet.

## Stellar Build Your Bridge · Stellar Passport

### Project Name

CrossFlow

### Summary

A treasury holding USDC needs euros. A second treasury needs dollars and holds EURC. CrossFlow lets them agree on exact amounts, sign both sides of the exchange and settle in one Stellar transaction. Each gets a receipt tied to the market quotes they reviewed.

### Stellar Usage

On Stellar Testnet, our Soroban contract exchanged 10.6500000 USDC for 10.0000000 EURC through two Stellar Asset Contract transfers at ledger 6353051. Each sponsored account signed the settlement and its own transfer. Both kept 0.0000000 XLM and unchanged sequence numbers. The relayer paid 0.0040644 XLM. The contract rejected an empty benchmark digest and a replay in separate on-chain tests.

The proof used two SDK keypairs under one harness. Independent browser wallet signing still needs an end-to-end test. V1 supports two-party fill-or-kill settlement on Testnet only.

### Ecosystem Integration

Horizon checks Circle trustlines and balances. Stellar RPC simulates the settlement and supplies the transaction records. We recorded 30 indicative Mainnet quotes across SDEX, Aquarius, Aquarius Split, Soroswap Direct and Soroswap Full Aggregator. Reflector’s Stellar DEX feed supplied a read-only reference of 1.06502 USDC per EURC, rounded. Both owners signed the snapshot digest and agreed on 1.065. No Mainnet funds moved.

### Repository

https://github.com/SmtDcs/crossflow

### Demo

https://crossflow-beryl.vercel.app

## Stellar Hacks · Full Orbit · DoraHacks BUIDL

### BUIDL Name

CrossFlow

### One-line description

Two treasuries exchange USDC and EURC atomically on Stellar while a relayer pays the network fee.

### Problem

A payment operator may sell stablecoins into thin liquidity while another operator needs the opposite trade. In our 20 December snapshot, the best of five quotes for 50,000 EURC was 1,194.91 basis points below the Reflector reference. That observation raises a practical question. Could two operators agree on a direct exchange before routing either order to market?

### Solution and technical implementation

CrossFlow shows both operators a market comparison. They choose exact amounts and sign Soroban V2 authorizations covering the settlement terms, the benchmark SHA-256 and their respective debits. The relayer submits one transaction. The Rust contract checks the signed limits, validity window and fill state before exchanging the assets directly. The receipt identifies the intents and the snapshot so a reviewer can reproduce the comparison.

### Working demo and evidence

At Testnet ledger 6353051, Treasury A paid 10.65 USDC and Treasury B paid 10.00 EURC. Neither held XLM or consumed a sequence number. The protocol charged zero basis points. Open Receipts to inspect the evidence, then Security Proofs for InvalidBenchmark #18 and AlreadyFilled #9. Run `pnpm verify` to compare the archived XDR with Testnet RPC while retained.

Contract ID
`CDWDX5V4A3G4MB7NM3KPDRNFKXE53ULNIOTMKPBJBZ3T6FPABECTLOGB`

[Settlement on Horizon](https://horizon-testnet.stellar.org/transactions/d88efa6f2e7b66420f6b0110a7e72631417ca6f356e1f86ce7d2b58eb93ef0c0)

### Scope and next steps

We built CrossFlow from scratch starting 20 December 2026 within the 14–29 December Full Orbit window. V1 handles one pair of opposing orders, fill-or-kill. The proof used two SDK keypairs in one harness. Our next tests are independent SEP-43 browser wallets and repeated market observations. The five-route comparison uses read-only Mainnet data. The simulator assumes a matched share and cannot establish actual demand or savings.

### Tech stack

Rust, Soroban, Stellar Asset Contracts, Stellar JavaScript SDK, Horizon, Stellar RPC, TypeScript, Fastify, React and Vite.

### Source code

https://github.com/SmtDcs/crossflow

### Live demo

https://crossflow-beryl.vercel.app

### Video

[DEMO_VIDEO_URL]
