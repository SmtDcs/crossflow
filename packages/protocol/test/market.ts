import assert from "node:assert/strict";
import test from "node:test";
import { aboveMarket, clear, marketRate, units } from "../src/index.ts";

test("a signed rate is compared with the market of this minute", () => {
  const market = marketRate("USDC 1.0000000 EURC 1.0672559 XLM ?");
  assert.deepEqual(market, { num: 10672559n, den: 10000000n });
  const signed = clear(units("10.65"), units("10")); // 1.065, the archived trade
  assert.equal(aboveMarket(signed, market!), -21);
  // The real swap of 24 December that brought 388.35 USDC for 383.81 EURC.
  assert.equal(
    aboveMarket({ num: 3883500000n, den: 3838130228n }, market!),
    -519,
  );
});
test("no price is no answer", () => {
  assert.equal(marketRate("USDC 1.0000000 EURC ? XLM 0.1103290"), null);
  assert.equal(marketRate(""), null);
  assert.equal(marketRate("EURC 1.0672559"), null);
});
