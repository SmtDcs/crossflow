import {
  Address,
  TransactionBuilder,
  rpc,
  xdr,
  nativeToScVal,
  type Transaction,
} from "@stellar/stellar-sdk";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { network, relayer, server } from "./network.ts";
export const addr = (a: string) => new Address(a).toScVal();
export const u32 = (n: number) => xdr.ScVal.scvU32(n);
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map(
        (k) =>
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: fields[k] }),
      ),
  );
export async function build(op: xdr.Operation) {
  return new TransactionBuilder(await server.getAccount(relayer.publicKey()), {
    fee: "1000",
    networkPassphrase: network,
  })
    .addOperation(op)
    .setTimeout(150)
    .build();
}
export async function submit(
  tx: Transaction,
  expectFailure = false,
  feeCap = 10_000_000n,
) {
  assert.equal(tx.networkPassphrase, network);
  assert.equal(tx.source, relayer.publicKey());
  console.log("Fee ceiling (stroops)", tx.fee);
  assert(BigInt(tx.fee) < feeCap);
  tx.sign(relayer);
  const sent = await server.sendTransaction(tx);
  const hash = Buffer.from(tx.hash()).toString("hex");
  assert.equal(sent.hash, hash);
  console.log(sent.status, hash);
  assert(
    ["PENDING", "DUPLICATE"].includes(sent.status),
    sent.errorResult?.toXDR("base64"),
  );
  for (let n = 0; n < 45; n++) {
    await delay(1500);
    const result = await server.getTransaction(hash);
    if (result.status === "NOT_FOUND") continue;
    assert.equal(result.status, expectFailure ? "FAILED" : "SUCCESS", hash);
    return { hash, result };
  }
  throw Error("Unconfirmed transaction " + hash);
}
