import {
  Address,
  Operation,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk/base";
import { clear, config, type Side, type Terms } from "./index.ts";
const addr = (s: string) => new Address(s).toScVal();
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const bytes = (s: string) => {
  if (!/^[a-f0-9]{64}$/.test(s)) throw Error("Expected 32 bytes.");
  return xdr.ScVal.scvBytes(
    Uint8Array.from(s.match(/../g)!, (v) => parseInt(v, 16)),
  );
};
const u32 = xdr.ScVal.scvU32;
const struct = (map: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(map)
      .sort()
      .map(
        (k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: map[k] }),
      ),
  );
const { USDC, EURC } = config.assets;
function debit(t: Terms, s: Side) {
  const a = s === "a";
  return {
    owner: t[s],
    other: a ? t.b : t.a,
    sell: a ? USDC.sac : EURC.sac,
    buy: a ? EURC.sac : USDC.sac,
    amount: BigInt(a ? t.usdc : t.eurc),
    minimum: BigInt(a ? t.eurc : t.usdc),
  };
}
export function operation(
  t: Terms,
  cancel?: Side,
  auth: xdr.SorobanAuthorizationEntry[] = [],
) {
  const rate = clear(BigInt(t.usdc), BigInt(t.eurc));
  if (
    t.a === t.b ||
    t.deadline !== t.start + 120 ||
    t.benchmark !== config.checksum
  )
    throw Error("Invalid proposal.");
  function intent(side: Side) {
    const d = debit(t, side);
    return struct({
      owner: addr(d.owner),
      recipient: addr(d.owner),
      sell_asset: addr(d.sell),
      buy_asset: addr(d.buy),
      sell_amount: i128(d.amount),
      min_output: i128(d.minimum),
      max_fee_bps: u32(0),
      valid_from: u32(t.start),
      deadline: u32(t.deadline),
      salt: bytes(side === "a" ? t.saltA : t.saltB),
    });
  }
  const params = struct({
    price_num: i128(rate.num),
    price_den: i128(rate.den),
    fee_bps: u32(0),
    benchmark_hash: bytes(t.benchmark),
  });
  return Operation.invokeContractFunction({
    contract: config.contract,
    function: cancel ? "cancel_intent" : "settle",
    args: cancel ? [intent(cancel)] : [intent("a"), intent("b"), params],
    auth,
  });
}
function checkNode(
  node: xdr.SorobanAuthorizedInvocation,
  op: xdr.Operation,
  count: number,
) {
  const f = node.function;
  if (
    op.body.type !== "invokeHostFunction" ||
    op.body.value.hostFunction.type !== "hostFunctionTypeInvokeContract" ||
    f.type !== "sorobanAuthorizedFunctionTypeContractFn" ||
    node.subInvocations.length !== count ||
    f.value.toXdr("base64") !== op.body.value.hostFunction.value.toXdr("base64")
  )
    throw Error("Unexpected authorization tree.");
}
// Reconstruct both calls independently before presenting any wallet prompt.
export function checkEntry(
  t: Terms,
  s: Side,
  e: xdr.SorobanAuthorizationEntry,
  cancel = false,
) {
  const c = e.credentials,
    d = debit(t, s);
  if (
    c.type !== "sorobanCredentialsAddressV2" ||
    Address.fromScAddress(c.value.address).toString() !== d.owner
  )
    throw Error("Unexpected V2 owner.");
  checkNode(
    e.rootInvocation,
    operation(t, cancel ? s : undefined),
    cancel ? 0 : 1,
  );
  if (!cancel)
    checkNode(
      e.rootInvocation.subInvocations[0],
      Operation.invokeContractFunction({
        contract: d.sell,
        function: "transfer",
        args: [addr(d.owner), addr(d.other), i128(d.amount)],
      }),
      0,
    );
  return c.value;
}
