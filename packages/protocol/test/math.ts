import test from "node:test";
import assert from "node:assert/strict";
import {
  clear,
  gcd,
  maxAmount,
  units,
  decimal,
  counterfactual,
  failover,
  inspectAccount,
  config,
} from "../src/index.ts";
import snapshot from "../../../evidence/benchmarks/mainnet-2026-12-20T17-33-42-763Z.json" with { type: "json" };
test("reduced price conserves both assets across per-side fee floors", () => {
  for (const x of [1n, 2000n, 53000n, maxAmount])
    for (const y of [1n, 1999n, 50000n, maxAmount])
      for (let f = 0; f <= 5; f++) {
        const r = clear(x, y, f);
        assert.equal(r.num * y, r.den * x);
        assert.equal(gcd(r.num, r.den), 1n);
        assert.equal(r.netB + r.feeX, x);
        assert.equal(r.netA + r.feeY, y);
        assert.equal(r.feeX, (x * BigInt(f)) / 10000n);
      }
});
test("invalid amounts, rates and floors fail", () => {
  for (const n of [0n, -1n, maxAmount + 1n]) assert.throws(() => clear(5n, n));
  for (const f of [-1, 6, 1.5]) assert.throws(() => clear(1n, 1n, f));
  assert.throws(() => clear(5n, 2000n, 5, 2000n));
  assert.throws(() => units("0.00000001"));
  assert.equal(units(decimal(maxAmount)), maxAmount);
});
test("spread reproduces every recorded route, including negative costs", () => {
  for (const row of snapshot.rows)
    for (const q of row.quotes) {
      const f = BigInt(row.fair),
        o = BigInt(q.out);
      assert.equal(counterfactual(f, o, 100).spread, q.costBps);
      assert.equal(counterfactual(f, o, 100).output, f);
      assert.equal(counterfactual(f, o, 0).savings, 0n);
    }
  assert.equal(counterfactual(10n, 5n, 50).output, 7n);
  assert.throws(() => counterfactual(1n, 1n, 101));
});
test("RPC order and read fallback", async () => {
  const urls: string[] = [];
  assert.equal(
    await failover(
      async (url) => {
        urls.push(url);
        throw Error();
      },
      async () => 123,
    ),
    123,
  );
  assert.deepEqual(urls, config.rpc);
});
test("Circle issuer, liabilities, buy capacity and auth are independent gates", () => {
  const account = {
    account_id: "a",
    num_sponsored: 4,
    num_sponsoring: 0,
    balances: Object.entries(config.assets).map(([asset_code, { issuer }]) => ({
      asset_type: "credit_alphanum4",
      asset_code,
      asset_issuer: String(issuer),
      balance: "4",
      selling_liabilities: "1",
      buying_liabilities: "2",
      limit: "5",
      is_authorized: true,
    })),
  };
  const inspect = () => inspectAccount(account, "USDC", units("4"), 1n);
  assert.equal(inspect().issues.length, 2);
  assert.equal(inspect().lines.USDC.available, "3.0000000");
  account.balances[1].asset_issuer = "wrong";
  account.balances[0].is_authorized = false;
  assert.match(inspect().issues.join(), /not authorized.*CAP-0073/);
});
