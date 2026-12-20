import { config, clear } from "../../packages/protocol/src/index.ts";
// Recheck archived evidence without any private keys or transaction submission.
import {
  Networks,
  TransactionBuilder,
  Transaction,
  StrKey,
  xdr,
  scValToNative,
  Address,
  buildAuthorizationEntryPreimage,
  Keypair,
  rpc,
} from "@stellar/stellar-sdk";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const dir = "evidence/testnet/";
const ledgers = {
  setup: 6352730,
  deployment: 6352771,
  settled: 6353051,
  AlreadyFilled: 6353052,
  InvalidBenchmark: 6353050,
};
const latest = process.argv.includes("--latest");
function proof(name: keyof typeof ledgers) {
  if (!latest)
    return JSON.parse(
      readFileSync(dir + name + "-" + ledgers[name] + ".json", "utf8"),
    );
  const file = readdirSync(dir)
    .filter((f) => f.startsWith(name + "-") && f.endsWith(".json"))
    .sort()
    .at(-1);
  assert(file);
  return JSON.parse(readFileSync(dir + file, "utf8"));
}
const digest = (data: Uint8Array) => createHash("sha256").update(data).digest();
const units = (s: string) => BigInt(s.replace(".", ""));
// RPC nodes can emit the same ledger changes in different orders and
// report their own execution timings. Preserve the order of contract events.
function consensusFields(meta: xdr.TransactionMeta) {
  assert.equal(meta.type, "v4");
  const m = meta.value;
  const encode = (v: { toXdr: (format: "base64") => string }) =>
    v.toXdr("base64");
  return {
    before: m.txChangesBefore.map(encode).sort(),
    after: m.txChangesAfter.map(encode).sort(),
    operations: m.operations.map((op) => ({
      changes: op.changes.map(encode).sort(),
      events: op.events.map(encode),
    })),
    events: m.events.map(encode),
    soroban: m.sorobanMeta?.toXdr("base64"),
    errors: m.diagnosticEvents
      .filter((e) => scValToNative(e.event.body.value.topics[0]) === "error")
      .map(encode),
  };
}
const network = Networks.TESTNET;
const setup = proof("setup");
const deploy = proof("deployment");
const settled = proof("settled");
const { accounts } = setup;
const offline = process.argv.includes("--offline");
async function pickLiveRpc(): Promise<rpc.Server | null> {
  if (offline) return null;
  let lastError: unknown;
  for (const url of config.rpc) {
    try {
      const candidate = new rpc.Server(url);
      if ((await candidate.getNetwork()).passphrase === network)
        return candidate;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError ?? Error("All configured Testnet RPC endpoints failed.");
}
const live = await pickLiveRpc();
if (live) {
  for (const hash of [setup.hash, deploy.upload, deploy.deploy]) {
    const r = await live.getTransaction(hash);
    assert(r.status === "SUCCESS");
    if (hash === deploy.upload)
      assert.equal(
        Buffer.from(scValToNative(r.returnValue!)).toString("hex"),
        deploy.wasmHash,
      );
    if (hash === deploy.deploy)
      assert.equal(scValToNative(r.returnValue!), deploy.contract);
  }
}
assert.equal(settled.contract, deploy.contract);
assert.equal(settled.wasmHash, deploy.wasmHash);
assert.equal(settled.network, network);
const replay = proof("AlreadyFilled"),
  invalid = proof("InvalidBenchmark");
const original = TransactionBuilder.fromXDR(settled.envelope, network);
assert(original instanceof Transaction);
const call = original.operations[0];
assert.equal(call.type, "invokeHostFunction");
assert.equal(call.func.type, "hostFunctionTypeInvokeContract");
const args = call.func.value.args.map((v) => scValToNative(v));
assert(invalid.ledger < settled.ledger && settled.ledger < replay.ledger);
for (const p of [settled, replay, invalid]) {
  const tx = TransactionBuilder.fromXDR(p.envelope, network);
  assert(tx instanceof Transaction);
  assert.equal(Buffer.from(tx.hash()).toString("hex"), p.hash);
  assert.equal(tx.source, accounts.relayer);
  assert.equal(tx.signatures.length, 1);
  assert(
    Keypair.fromPublicKey(tx.source).verify(
      tx.hash(),
      tx.signatures[0].signature.value,
    ),
  );
  const meta = xdr.TransactionMeta.fromXdr(p.meta, "base64");
  const result = xdr.TransactionResult.fromXdr(p.result, "base64");
  assert.equal(meta.type, "v4");
  assert.equal(String(result.feeCharged), p.fee);
  if (live) {
    const r = await live.getTransaction(p.hash);
    assert(r.status !== "NOT_FOUND");
    assert.equal(r.status, p.status);
    assert.equal(r.ledger, p.ledger);
    assert.equal(r.envelopeXdr.toXdr("base64"), p.envelope);
    assert.deepEqual(consensusFields(r.resultMetaXdr), consensusFields(meta));
    assert.equal(r.resultXdr.toXdr("base64"), p.result);
  }
  const op = tx.operations[0];
  assert.equal(tx.operations.length, 1);
  assert.equal(op.type, "invokeHostFunction");
  assert.equal(op.func.type, "hostFunctionTypeInvokeContract");
  assert.equal(
    Address.fromScAddress(op.func.value.contractAddress).toString(),
    deploy.contract,
  );
  assert.equal(op.func.value.functionName.toString(), "settle");
  if (p !== settled) {
    assert.equal(result.result.type, "txFailed");
    assert.equal(p.status, "FAILED");
    assert.equal(p.name, p === replay ? "AlreadyFilled" : "InvalidBenchmark");
    assert.equal(p.code, p === replay ? 9 : 18);
    assert.deepEqual(
      op.auth?.map((e) => e.toXdr("base64")),
      call.auth?.map((e) => e.toXdr("base64")),
    );
    assert.deepEqual(
      op.func.value.args.map((v) => scValToNative(v)),
      p === replay
        ? args
        : [
            args[0],
            args[1],
            { ...args[2], benchmark_hash: new Uint8Array(32) },
          ],
    );
    assert(
      meta.value.diagnosticEvents.some((e) => {
        const [topic, err] = e.event.body.value.topics.map((v) =>
          scValToNative(v),
        );
        return (
          topic === "error" && err?.type === "contract" && err.code === p.code
        );
      }),
    );
    console.log(p.name, p.hash);
    continue;
  }
  assert.equal(p.status, "SUCCESS");
  assert.equal(result.result.type, "txSuccess");
  assert.equal(op.auth?.length, 2);
  const owners = new Set<string>();
  for (const entry of op.auth!) {
    const cred = entry.credentials;
    assert.equal(cred.type, "sorobanCredentialsAddressV2");
    const owner = Address.fromScAddress(cred.value.address).toString();
    owners.add(owner);
    const root = entry.rootInvocation;
    assert.equal(root.function.type, "sorobanAuthorizedFunctionTypeContractFn");
    assert.equal(
      root.function.value.toXdr("base64"),
      op.func.value.toXdr("base64"),
    );
    assert.equal(root.subInvocations.length, 1);
    const preimage = buildAuthorizationEntryPreimage(
      entry,
      cred.value.signatureExpirationLedger,
      network,
    );
    const [sig] = scValToNative(cred.value.signature);
    assert.equal(StrKey.encodeEd25519PublicKey(sig.public_key), owner);
    assert(
      Keypair.fromPublicKey(owner).verify(
        digest(preimage.toXdr()),
        sig.signature,
      ),
    );
  }
  assert.deepEqual(owners, new Set([accounts.a, accounts.b]));
  const events = meta.value.operations[0].events;
  assert.equal(events.length, 3);
  assert.deepEqual(
    events.map((e) => StrKey.encodeContract(e.contractId!.value)),
    [deploy.config.usdc, deploy.config.eurc, deploy.contract],
  );
  const returnValue = meta.value.sorobanMeta!.returnValue!;
  assert.equal(
    events[2].body.value.data.toXdr("base64"),
    returnValue.toXdr("base64"),
  );
  assert.equal(scValToNative(events[2].body.value.topics[0]), "settled");
  const receipt = scValToNative(returnValue);
  const normalized = JSON.parse(
    JSON.stringify(receipt, (_, v) =>
      v instanceof Uint8Array
        ? Buffer.from(v).toString("hex")
        : typeof v === "bigint"
          ? String(v)
          : v,
    ),
  );
  assert.deepEqual(normalized, p.receipt);
  assert.deepEqual(p.events[2].data, p.receipt);
  assert.equal(receipt.ledger, p.ledger);
  assert.equal(receipt.fee_bps, 0);
  assert.equal(receipt.owner_a, accounts.a);
  assert.equal(receipt.owner_b, accounts.b);
  const hash = Buffer.from(receipt.benchmark_hash).toString("hex");
  assert.equal(hash, config.checksum);
  assert.equal(
    digest(
      readFileSync("evidence/benchmarks/" + config.benchmarkFile),
    ).toString("hex"),
    hash,
  );
  const { num, den } = clear(receipt.usdc_sold, receipt.eurc_sold);
  assert.equal(receipt.price_num, num);
  assert.equal(receipt.price_den, den);
  if (!latest) {
    assert.equal(settled.ledger, ledgers.settled);
    assert.equal(settled.contract, config.contract);
    assert.equal(normalized.usdc_sold, config.flagship.usdc);
    assert.equal(normalized.eurc_sold, config.flagship.eurc);
  }
  const { before, after } = p;
  for (const i of [0, 1]) {
    const [topic, sender, receiver] = events[i].body.value.topics.map((v) =>
      scValToNative(v),
    );
    assert.deepEqual(
      [topic, sender, receiver],
      ["transfer", before[i].owner, before[1 - i].owner],
    );
    assert.equal(before[i].owner, i === 0 ? accounts.a : accounts.b);
    assert.equal(after[i].owner, before[i].owner);
    assert.equal(before[i].sequence, after[i].sequence);
    assert.equal(before[i].balances.XLM, "0.0000000");
    assert.equal(after[i].balances.XLM, "0.0000000");
    const asset = i === 0 ? "USDC" : "EURC";
    const gross = i === 0 ? receipt.usdc_sold : receipt.eurc_sold;
    assert.equal(scValToNative(events[i].body.value.data), gross);
    for (const j of [0, 1])
      assert.equal(
        units(after[j].balances[asset]) - units(before[j].balances[asset]),
        i === j ? -gross : gross,
      );
  }
  assert.equal(before[2].owner, accounts.relayer);
  assert.equal(BigInt(after[2].sequence) - BigInt(before[2].sequence), 1n);
  assert.equal(
    units(before[2].balances.XLM) - units(after[2].balances.XLM),
    BigInt(p.fee),
  );
  console.log("Two V2 signatures and atomic settlement verified", p.hash);
}
