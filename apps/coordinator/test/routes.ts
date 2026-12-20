import test from "node:test";
import assert from "node:assert/strict";
import {
  Address,
  authorizeEntry,
  Keypair,
  Networks,
  xdr,
} from "@stellar/stellar-sdk";
import { config, type Terms, type Side } from "@crossflow/protocol";
import { operation, checkEntry } from "@crossflow/protocol/auth";
import { createServer } from "../src/server.ts";
import type { Entry } from "../src/stellar.ts";
import { Operation, nativeToScVal } from "@stellar/stellar-sdk";
const a = Keypair.random(),
  b = Keypair.random();
const data = { a: a.publicKey(), b: b.publicKey(), usdc: "53", eurc: "50" };
function node(
  op: xdr.Operation,
  children: xdr.SorobanAuthorizedInvocation[] = [],
) {
  assert.equal(op.body.type, "invokeHostFunction");
  const fn = op.body.value.hostFunction;
  assert.equal(fn.type, "hostFunctionTypeInvokeContract");
  return new xdr.SorobanAuthorizedInvocation({
    function:
      xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        fn.value,
      ),
    subInvocations: children,
  });
}
function record(t: Terms, _source: string, cancel?: Side) {
  const sides: Side[] = cancel ? [cancel] : ["a", "b"];
  return Promise.resolve(
    sides.map((s) => {
      const owner = new Address(t[s]),
        other = new Address(t[s === "a" ? "b" : "a"]),
        token = s === "a" ? "USDC" : "EURC";
      const child = node(
        Operation.invokeContractFunction({
          contract: config.assets[token].sac,
          function: "transfer",
          args: [
            owner.toScVal(),
            other.toScVal(),
            nativeToScVal(BigInt(s === "a" ? t.usdc : t.eurc), {
              type: "i128",
            }),
          ],
        }),
      );
      const rootInvocation = node(operation(t, cancel), cancel ? [] : [child]);
      return new xdr.SorobanAuthorizationEntry({
        rootInvocation,
        credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
          new xdr.SorobanAddressCredentials({
            address: owner.toScAddress(),
            nonce: BigInt(12),
            signatureExpirationLedger: 0,
            signature: xdr.ScVal.scvVoid(),
          }),
        ),
      });
    }),
  );
}
const fake = {
  ledger: async () => 1,
  record,
  submit: async (_t: Terms, entries: Entry[]) => {
    assert.equal(entries.length, 2);
    return "submitted";
  },
};
test("public endpoints expose evidence without server credentials", async () => {
  const app = createServer();
  for (const path of ["health", "config", "benchmarks/latest", "evidence"]) {
    const r = await app.inject("/v1/" + path);
    assert.equal(r.statusCode, 200);
    assert.doesNotMatch(r.body, /SECRET|API_KEY/);
    if (path === "benchmarks/latest")
      assert.equal(
        r.json().snapshot.rows.flatMap((r: { quotes: unknown[] }) => r.quotes)
          .length,
        30,
      );
  }
  await app.close();
});
test("invalid inputs never reach network", async () => {
  const app = createServer();
  for (const payload of [
    { ...data, b: data.a },
    { ...data, usdc: "0" },
    { ...data, a: "G" },
    { ...data, eurc: "1.5" },
    { ...data, fee: 1 },
  ])
    assert.equal(
      (await app.inject({ method: "POST", url: "/v1/matches", payload }))
        .statusCode,
      400,
    );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/v1/preflight",
        payload: { address: "G", sell: "EURC" },
      })
    ).statusCode,
    400,
  );
  await app.close();
});
for (const writable of [true, false])
  test(
    "side isolation, signature binding, cancellation and expiry / " +
      (writable ? "relay" : "read-only"),
    async () => {
      let now = 0;
      const app = createServer(
        writable ? Keypair.random() : undefined,
        fake,
        () => now,
      );
      const r = (url: string, token?: string, payload?: object) =>
        app.inject({
          url: "/v1/" + url,
          method: payload ? "POST" : "GET",
          headers: token ? { authorization: "Bearer " + token } : {},
          payload,
        });
      const { id, tokens, terms } = (
        await r("matches", undefined, data)
      ).json();
      const path = "matches/" + id;
      assert.equal((await r(path)).json().entry, undefined);
      assert.equal((await r(path, "wrong")).statusCode, 403);
      assert.equal(
        (await r(path + "/submit", tokens.a, {})).statusCode,
        writable ? 409 : 503,
      );
      for (const s of ["a", "b"] as const) {
        const { entry } = (await r(path, tokens[s])).json();
        const e = xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64");
        checkEntry(terms, s, e);
        assert.throws(() => checkEntry({ ...terms, eurc: "51" }, s, e));
        const cancel = (
          await r("intents/cancel-prep", tokens[s], { id })
        ).json();
        checkEntry(
          terms,
          s,
          xdr.SorobanAuthorizationEntry.fromXdr(cancel.entry, "base64"),
          true,
        );
        const sig = async (deadline: number, network: string) => ({
          signedEntry: (
            await authorizeEntry(e, s === "a" ? a : b, deadline, network)
          ).toXdr("base64"),
        });
        const signed = await sig(121, Networks.TESTNET);
        for (const invalid of [
          await sig(120, Networks.TESTNET),
          await sig(121, Networks.PUBLIC),
        ])
          assert.equal(
            (await r(path + "/signatures", tokens[s], invalid)).statusCode,
            403,
          );
        assert.equal(
          (await r(path + "/signatures", tokens[s === "a" ? "b" : "a"], signed))
            .statusCode,
          403,
        );
        assert.equal(
          (await r(path + "/signatures", tokens[s], signed)).statusCode,
          200,
        );
      }
      assert.equal(
        (await r(path + "/submit", tokens.a, {})).statusCode,
        writable ? 200 : 503,
      );
      now = 300001;
      assert.equal((await r(path, tokens.b)).statusCode, 404);
      await app.close();
    },
  );
