import { Address, Operation, scValToNative } from "@stellar/stellar-sdk";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { accounts, record, server, usdc, eurc, network } from "./network.ts";
import { addr, build, struct, submit, u32 } from "./tx.ts";

const wasm = readFileSync(
  "target/wasm32v1-none/release/crossflow_settlement.wasm",
);
const wasmHash = createHash("sha256").update(wasm).digest();
async function deploy(op: Parameters<typeof build>[0]) {
  const { hash, result } = await submit(
    await server.prepareTransaction(await build(op)),
    false,
    200_000_000n,
  );
  assert(result.status === "SUCCESS" && result.returnValue);
  return {
    hash,
    ledger: result.ledger,
    value: scValToNative(result.returnValue),
  };
}
const upload = await deploy(Operation.uploadContractWasm({ wasm }));
assert(wasmHash.equals(upload.value));
const config = struct({
  usdc: addr(usdc),
  eurc: addr(eurc),
  admin: addr(accounts.sponsor),
  fee_recipient: addr(accounts.relayer),
  max_protocol_fee_bps: u32(0),
  max_window_ledgers: u32(120),
  max_horizon_ledgers: u32(17280),
  version: u32(1),
});
const deployed = await deploy(
  Operation.createCustomContract({
    address: new Address(accounts.relayer),
    wasmHash,
    salt: randomBytes(32),
    constructorArgs: [config],
  }),
);
const proof = {
  network,
  wasmHash: wasmHash.toString("hex"),
  upload: upload.hash,
  deploy: deployed.hash,
  ledger: deployed.ledger,
  contract: deployed.value,
  config: scValToNative(config),
};
console.log(proof);
record("deployment-" + deployed.ledger, proof);
