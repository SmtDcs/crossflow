import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  Address,
  Transaction,
  TransactionBuilder,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { config } from "@crossflow/protocol";
import proof from "../../web/src/data/settled-6353051.json" with { type: "json" };
import trees from "../../web/src/data/trees.json" with { type: "json" };

test("embedded archives preserve original bytes and a shared commitment", () => {
  assert.equal(proof.receipt.benchmark_hash, config.checksum);
  for (const path of [
    "testnet/AlreadyFilled-6353052",
    "testnet/InvalidBenchmark-6353050",
    "testnet/deployment-6352771",
    "testnet/settled-6353051",
    "benchmarks/mainnet-2026-12-20T17-33-42-763Z",
  ]) {
    const bytes = readFileSync("evidence/" + path + ".json");
    assert.deepEqual(
      readFileSync("apps/web/src/data/" + path.split("/")[1] + ".json"),
      bytes,
    );
    if (path.startsWith("benchmarks"))
      assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        config.checksum,
      );
  }
});

test("both displayed trees decode exactly from the confirmed envelope", () => {
  function tree(n: xdr.SorobanAuthorizedInvocation): unknown {
    const f = n.function;
    assert.equal(f.type, "sorobanAuthorizedFunctionTypeContractFn");
    return {
      contract: Address.fromScAddress(f.value.contractAddress).toString(),
      function: f.value.functionName.toString(),
      args: f.value.args.map((x) => scValToNative(x)),
      calls: n.subInvocations.map(tree),
    };
  }
  const tx = TransactionBuilder.fromXDR(proof.envelope, config.passphrase);
  assert(tx instanceof Transaction);
  const op = tx.operations[0];
  assert.equal(op.type, "invokeHostFunction");
  const decoded = op.auth!.map((e) => {
    const c = e.credentials;
    assert.equal(c.type, "sorobanCredentialsAddressV2");
    return {
      owner: Address.fromScAddress(c.value.address).toString(),
      type: c.type,
      deadline: c.value.signatureExpirationLedger,
      nonce: c.value.nonce,
      root: tree(e.rootInvocation),
    };
  });
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(decoded, (_, v) =>
        v instanceof Uint8Array
          ? Buffer.from(v).toString("hex")
          : typeof v === "bigint"
            ? String(v)
            : v,
      ),
    ),
    trees,
  );
});
