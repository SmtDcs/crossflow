import {
  Account,
  Address,
  authorizeEntry,
  Keypair,
  rpc,
  scValToNative,
  StrKey,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { config, failover, type Terms, type Side } from "@crossflow/protocol";
import { checkEntry, operation } from "@crossflow/protocol/auth";
export type Entry = xdr.SorobanAuthorizationEntry;
export class Diagnostic extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export async function verify(
  t: Terms,
  s: Side,
  original: Entry,
  signed: string,
) {
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(signed, "base64");
  const cred = checkEntry(t, s, entry);
  const signatures = scValToNative(cred.signature);
  if (
    !Array.isArray(signatures) ||
    signatures.length !== 1 ||
    StrKey.encodeEd25519PublicKey(signatures[0].public_key) !== t[s]
  )
    throw Error();
  // The SDK verifies Ed25519 against the original nonce, tree, expiry and network.
  const expected = await authorizeEntry(
    original,
    async () => signatures[0].signature,
    t.deadline,
    config.passphrase,
    t[s],
  );
  if (expected.toXdr("base64") !== signed) throw Error();
  return expected;
}
async function online<T>(fn: (server: rpc.Server) => Promise<T>) {
  const result = await failover(async (url) => {
    const server = new rpc.Server(url, { timeout: 6500 });
    if ((await server.getNetwork()).passphrase !== config.passphrase)
      throw Error();
    try {
      return { value: await fn(server) };
    } catch (e) {
      if (e instanceof Diagnostic) return { error: e };
      throw e;
    }
  }).catch(() => {
    throw new Diagnostic("Testnet RPC unavailable.", 503);
  });
  if (result.error) throw result.error;
  return result.value;
}
async function build(server: rpc.Server, source: string, op: xdr.Operation) {
  const account = await server.getAccount(source).catch(async () => {
    const r = await fetch(config.horizon + "/accounts/" + source, {
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw Error();
    return new Account(source, (await r.json()).sequence);
  });
  return new TransactionBuilder(account, {
    fee: "1000",
    networkPassphrase: config.passphrase,
  })
    .addOperation(op)
    .setTimeout(120)
    .build();
}
function success(sim: rpc.Api.SimulateTransactionResponse) {
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    const code = rpc.Api.isSimulationError(sim)
      ? sim.error.match(/Error\(Contract, #\d+\)/)?.[0]
      : null;
    throw new Diagnostic(
      "Testnet simulation rejected. " +
        (code ?? "Check trustlines, balances and deadline."),
      422,
    );
  }
  return sim;
}
export const stellar = {
  ledger: () => online(async (rpc) => (await rpc.getLatestLedger()).sequence),
  record: (t: Terms, source: string, cancel?: Side) =>
    online(async (server) => {
      const tx = await build(server, source, operation(t, cancel));
      const entries = success(
        await server.simulateTransaction(tx, undefined, "record", true),
      ).result!.auth;
      const sides: Side[] = cancel ? [cancel] : ["a", "b"];
      if (entries.length !== sides.length)
        throw new Diagnostic("Unexpected authorization count.", 502);
      return sides.map((s) => {
        const entry = entries.find(
          (e) =>
            e.credentials.type === "sorobanCredentialsAddressV2" &&
            Address.fromScAddress(e.credentials.value.address).toString() ===
              t[s],
        );
        if (!entry) throw new Diagnostic("Missing V2 authorization.", 502);
        checkEntry(t, s, entry, !!cancel);
        return entry;
      });
    }),
  async submit(t: Terms, auth: Entry[], key: Keypair) {
    const tx = await online(async (server) => {
      const raw = await build(
        server,
        key.publicKey(),
        operation(t, undefined, auth),
      );
      const sim = success(
        await server.simulateTransaction(raw, undefined, "enforce"),
      );
      const prepared = rpc.assembleTransaction(raw, sim).build();
      if (
        BigInt(prepared.fee) > 1000000n ||
        prepared.source !== key.publicKey() ||
        sim.latestLedger > t.deadline
      )
        throw new Diagnostic("Fee, source or deadline check failed.", 422);
      return prepared;
    });
    tx.sign(key);
    const hash = Buffer.from(tx.hash()).toString("hex");
    // On transport failure retry only the identical signed envelope.
    const sent = await online((server) => server.sendTransaction(tx));
    if (sent.hash !== hash || !["PENDING", "DUPLICATE"].includes(sent.status))
      throw new Diagnostic(
        "Testnet rejected submission. Retry after checking the source account.",
        422,
      );
    return hash;
  },
};
