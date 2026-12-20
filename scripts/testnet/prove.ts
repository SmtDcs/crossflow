import { config, clear } from "../../packages/protocol/src/index.ts";
import {
  Address,
  authorizeEntry,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  a,
  b,
  accounts,
  network,
  server,
  horizon,
  eurc,
  usdc,
  record,
} from "./network.ts";
import { addr, build, i128, struct, submit, u32 } from "./tx.ts";

function latest(dir: string, prefix: string) {
  const file = readdirSync(dir)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".json"))
    .sort()
    .at(-1);
  assert(file);
  return readFileSync(dir + "/" + file);
}
const deployment = JSON.parse(
  latest("evidence/testnet", "deployment-").toString(),
);
const { contract, wasmHash } = deployment;
assert.equal(deployment.network, network);
assert.equal(deployment.config.admin, accounts.sponsor);
const benchmark = createHash("sha256")
  .update(readFileSync("evidence/benchmarks/" + config.benchmarkFile))
  .digest();
assert.equal(benchmark.toString("hex"), config.checksum);
const usd = BigInt(process.env.USDC_UNITS ?? config.flagship.usdc);
const eur = BigInt(process.env.EURC_UNITS ?? config.flagship.eurc);
const { num, den } = clear(usd, eur);
const bytes = xdr.ScVal.scvBytes;
const start = (await server.getLatestLedger()).sequence;
const deadline = start + 120;
function intent(
  owner: string,
  sell: string,
  buy: string,
  gross: bigint,
  min: bigint,
) {
  return struct({
    owner: addr(owner),
    recipient: addr(owner),
    sell_asset: addr(sell),
    buy_asset: addr(buy),
    sell_amount: i128(gross),
    min_output: i128(min),
    max_fee_bps: u32(0),
    valid_from: u32(start),
    deadline: u32(deadline),
    salt: bytes(randomBytes(32)),
  });
}
const left = intent(accounts.a, usdc, eurc, usd, eur);
const right = intent(accounts.b, eurc, usdc, eur, usd);
function operation(
  auth: xdr.SorobanAuthorizationEntry[] = [],
  hash = benchmark,
) {
  const params = struct({
    price_num: i128(num),
    price_den: i128(den),
    fee_bps: u32(0),
    benchmark_hash: bytes(hash),
  });
  return Operation.invokeContractFunction({
    contract,
    function: "settle",
    args: [left, right, params],
    auth,
  });
}
function checkInvocation(
  node: xdr.SorobanAuthorizedInvocation,
  expected: xdr.Operation,
  count: number,
) {
  assert.equal(node.function.type, "sorobanAuthorizedFunctionTypeContractFn");
  assert.equal(expected.body.type, "invokeHostFunction");
  const fn = expected.body.value.hostFunction;
  assert.equal(fn.type, "hostFunctionTypeInvokeContract");
  assert.equal(node.function.value.toXdr("base64"), fn.value.toXdr("base64"));
  assert.equal(node.subInvocations.length, count);
}
const raw = await build(operation());
const sim = await server.simulateTransaction(raw, undefined, "record", true);
if (!rpc.Api.isSimulationSuccess(sim) || !sim.result)
  throw Error(JSON.stringify(sim).slice(0, 1500));
const entries = sim.result.auth;
assert.equal(entries.length, 2);
const credentials = [];
const signed = [];
for (const entry of entries) {
  const c = entry.credentials;
  assert(
    c.type === "sorobanCredentialsAddressV2" ||
      c.type === "sorobanCredentialsAddress",
  );
  const owner = Address.fromScAddress(c.value.address).toString();
  assert(owner === accounts.a || owner === accounts.b);
  const first = owner === accounts.a;
  checkInvocation(entry.rootInvocation, operation(), 1);
  checkInvocation(
    entry.rootInvocation.subInvocations[0],
    Operation.invokeContractFunction({
      contract: first ? usdc : eurc,
      function: "transfer",
      args: [
        addr(owner),
        addr(first ? accounts.b : accounts.a),
        i128(first ? usd : eur),
      ],
    }),
    0,
  );
  credentials.push({ owner, type: c.type, deadline });
  signed.push(
    await authorizeEntry(entry, first ? a : b, deadline, network, owner),
  );
}
assert.equal(new Set(credentials.map((c) => c.owner)).size, 2);
console.log(credentials);
const withAuth = operation(signed);
async function prepare() {
  const tx = await build(withAuth);
  const sim = await server.simulateTransaction(tx, undefined, "enforce");
  if (!rpc.Api.isSimulationSuccess(sim))
    throw Error(JSON.stringify(sim).slice(0, 1200));
  return rpc.assembleTransaction(tx, sim).build();
}
async function snapshot(minLedger = 0) {
  for (let i = 0; i < 30; i++) {
    const users = await Promise.all(
      [accounts.a, accounts.b, accounts.relayer].map(async (owner) => {
        const acc = await horizon.loadAccount(owner);
        const balances = Object.fromEntries(
          acc.balances.map((b) => [
            b.asset_type === "native"
              ? "XLM"
              : b.asset_type === "liquidity_pool_shares"
                ? "LP"
                : b.asset_code,
            b.balance,
          ]),
        );
        return {
          owner,
          sequence: acc.sequence,
          sponsored: acc.num_sponsored,
          balances,
          lastModified: acc.last_modified_ledger,
        };
      }),
    );
    if (users[2].lastModified >= minLedger) return users;
    await delay(1000);
  }
  throw Error("Horizon lag");
}
function metadata({ hash, result }: Awaited<ReturnType<typeof submit>>) {
  return {
    hash,
    ledger: result.ledger,
    closed: result.createdAt,
    status: result.status,
    fee: result.resultXdr.feeCharged,
    envelope: result.envelopeXdr.toXdr("base64"),
    result: result.resultXdr.toXdr("base64"),
    meta: result.resultMetaXdr.toXdr("base64"),
  };
}
// Keep the successful footprint to submit deliberately invalid calls on Testnet.
// RPC refuses to prepare failing calls. Check the precise reason independently.
async function negative(
  template: Transaction,
  op: xdr.Operation,
  code: number,
  name: string,
) {
  const raw = await build(op);
  const sim = await server.simulateTransaction(raw, undefined, "enforce");
  assert(rpc.Api.isSimulationError(sim));
  console.log(sim.error.slice(0, 140));
  assert(sim.error.includes("Error(Contract, #" + code + ")"));
  const ext = template.toEnvelope().value.tx.ext;
  assert.equal(ext.type, "sorobanData");
  const tx = TransactionBuilder.cloneFrom(raw, {
    fee: template.fee,
    sorobanData: ext.value,
    networkPassphrase: network,
  }).build();
  const failure = await submit(tx, true);
  const proof = {
    ...metadata(failure),
    name,
    code,
    simulationLedger: sim.latestLedger,
    simulationError: sim.error.split("\n")[0],
    diagnostics: failure.result.diagnosticEventsXdr?.map((e) =>
      e.toXdr("base64"),
    ),
  };
  record(name + "-" + proof.ledger, proof);
  return proof;
}
const [aState, bState] = await snapshot();
for (const state of [aState, bState])
  assert.equal(state.balances.XLM, "0.0000000");
assert(BigInt(aState.balances.USDC.replace(".", "")) >= usd);
assert(BigInt(bState.balances.EURC.replace(".", "")) >= eur);
const prepared = await prepare();
await negative(
  prepared,
  operation(signed, Buffer.alloc(32)),
  18,
  "InvalidBenchmark",
);
const live = await prepare();
const before = await snapshot();
console.log(before);
const success = await submit(live);
const after = await snapshot(success.result.ledger);
assert(success.result.status === "SUCCESS" && success.result.returnValue);
const events = success.result.events.contractEventsXdr.flat().map((e) => ({
  contract: e.contractId ? StrKey.encodeContract(e.contractId.value) : null,
  topics: e.body.value.topics.map((v) => scValToNative(v)),
  data: scValToNative(e.body.value.data),
}));
const receipt = scValToNative(success.result.returnValue);
const proof = {
  network,
  contract,
  wasmHash,
  ...metadata(success),
  credentials,
  before,
  after,
  events,
  receipt,
};
record("settled-" + proof.ledger, proof);
console.log(after, events);
await negative(live, withAuth, 9, "AlreadyFilled");
assert.deepEqual(
  events.map((e) => [e.contract, e.topics[0]]),
  [
    [usdc, "transfer"],
    [eurc, "transfer"],
    [contract, "settled"],
  ],
);
assert.deepEqual(events[2].data, receipt);
assert(Buffer.from(receipt.benchmark_hash).equals(benchmark));
const units = (s: string) => BigInt(s.replace(".", ""));
for (const i of [0, 1]) {
  assert.equal(before[i].balances.XLM, "0.0000000");
  assert.equal(after[i].balances.XLM, before[i].balances.XLM);
  assert.equal(after[i].sequence, before[i].sequence);
  for (const [asset, amount] of [
    ["USDC", -usd],
    ["EURC", eur],
  ] as const) {
    assert.equal(
      units(after[i].balances[asset]) - units(before[i].balances[asset]),
      i === 0 ? amount : -amount,
    );
  }
}
assert.equal(BigInt(after[2].sequence) - BigInt(before[2].sequence), 1n);
assert.equal(
  units(before[2].balances.XLM) - units(after[2].balances.XLM),
  BigInt(proof.fee),
);
console.log("Verified", proof.hash);
