import {
  Asset,
  Operation as op,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  a,
  b,
  network,
  assets,
  horizon,
  sponsor,
  accounts,
  record,
} from "./network.ts";
const source = sponsor.publicKey();
async function fund() {
  try {
    await horizon.loadAccount(source);
    return;
  } catch (e) {
    if ((e as { response?: { status: number } }).response?.status !== 404)
      throw e;
  }
  const result = await fetch("https://friendbot.stellar.org/?addr=" + source);
  if (!result.ok) throw Error("Friendbot HTTP " + result.status);
}
await fund();
const builder = new TransactionBuilder(await horizon.loadAccount(source), {
  fee: "1000",
  networkPassphrase: network,
});
builder.addOperation(
  op.createAccount({ destination: accounts.relayer, startingBalance: "50" }),
);
for (const owner of [a, b]) {
  const destination = owner.publicKey();
  builder
    .addOperation(
      op.beginSponsoringFutureReserves({ sponsoredId: destination }),
    )
    .addOperation(op.createAccount({ destination, startingBalance: "0" }));
  for (const asset of assets)
    builder.addOperation(op.changeTrust({ asset, source: destination }));
  builder.addOperation(op.endSponsoringFutureReserves({ source: destination }));
}
const quotes = [];
for (const [i, asset] of assets.entries()) {
  const sendAmount = i === 0 ? "10" : "100";
  const { records } = await horizon
    .strictSendPaths(Asset.native(), sendAmount, [asset])
    .call();
  const best = records.sort(
    (x, y) => Number(y.destination_amount) - Number(x.destination_amount),
  )[0];
  if (!best) throw Error("No XLM route for " + asset.code);
  const path = best.path.map((p) =>
    p.asset_type === "native"
      ? Asset.native()
      : new Asset(p.asset_code!, p.asset_issuer!),
  );
  const destMin = i === 0 ? "0.0000107" : "0.0000100";
  const destination = i === 0 ? accounts.a : accounts.b;
  quotes.push({ destination, sendAmount, destMin, quote: best });
  builder.addOperation(
    op.pathPaymentStrictSend({
      sendAsset: Asset.native(),
      sendAmount,
      destination,
      destAsset: asset,
      destMin,
      path,
    }),
  );
}
const tx = builder.setTimeout(120).build();
tx.sign(sponsor, a, b);
try {
  const { hash, ledger } = await horizon.submitTransaction(tx);
  console.log({ hash, ledger });
  record("setup-" + ledger, { accounts, hash, ledger, quotes });
} catch (e) {
  console.error(
    (e as { response?: { data: unknown } }).response?.data ?? String(e),
  );
  process.exitCode = 1;
}
