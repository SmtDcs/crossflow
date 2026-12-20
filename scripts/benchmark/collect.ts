// Public market data only. The RPC transport allows simulation only.
import {
  Account,
  Asset,
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal as sc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const startedAt = new Date().toISOString();
const network = Networks.PUBLIC;
const usd = new Asset(
  "USDC",
  "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
);
const eur = new Asset(
  "EURC",
  "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2",
);
const router = "CAG5LRYQ5JVEUI5TEID72EYOVX44TTUJT5BQR2J6J77FH65PCCFAJDDH";
const oracle = "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M";
const rpcHosts = [
  "https://soroban-rpc.mainnet.stellar.gateway.fm",
  "https://mainnet.sorobanrpc.com",
  "https://stellar-soroban-public.nodies.app",
];
const apiKey = process.env.SOROSWAP_API_KEY;
const scale = 10_000_000n;
const now = () => Math.floor(Date.now() / 1000);
const address = (id: string) => new Address(id).toScVal();
async function request(
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json", ...headers } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  return await r.json();
}
async function read(id: string, method: string, ...args: xdr.ScVal[]) {
  const tx = new TransactionBuilder(new Account(usd.issuer!, "0"), {
    networkPassphrase: network,
    fee: "100",
  })
    .addOperation(new Contract(id).call(method, ...args))
    .setTimeout(60)
    .build();
  for (const host of rpcHosts) {
    try {
      const r = await request(host, {
        jsonrpc: "2.0",
        id: 1,
        method: "simulateTransaction",
        params: { transaction: tx.toXDR() },
      });
      if (!r.result?.results?.[0]?.xdr) throw Error("simulation failed");
      return {
        value: scValToNative(
          xdr.ScVal.fromXdr(r.result.results[0].xdr, "base64"),
        ),
        ledger: r.result.latestLedger,
        host,
      };
    } catch {
      console.warn(method, "unavailable at", host);
    }
  }
  throw Error("RPC unavailable");
}

async function sdex(from: Asset, to: Asset, size: number) {
  const q = new URLSearchParams({
    source_asset_type: from.getAssetType(),
    source_asset_code: from.code,
    source_asset_issuer: from.issuer!,
    source_amount: String(size),
    destination_assets: to.toString(),
  });
  for (const host of [
    "https://horizon.stellar.org",
    "https://horizon.stellar.lobstr.co",
  ]) {
    try {
      const rows = (await request(host + "/paths/strict-send?" + q))._embedded
        .records;
      const paths = rows
        .filter(
          (r: Record<string, string>) =>
            r.destination_asset_code === to.code &&
            r.destination_asset_issuer === to.issuer &&
            /^\d+\.\d{7}$/.test(r.destination_amount),
        )
        .map((r: { destination_amount: string; path: unknown }) => ({
          out: BigInt(r.destination_amount.replace(".", "")),
          path: r.path,
          host,
        }));
      if (paths.length)
        return paths.reduce((x: { out: bigint }, y: { out: bigint }) =>
          x.out > y.out ? x : y,
        );
    } catch {
      console.warn("SDEX unavailable at", host);
    }
  }
  throw Error("no SDEX path");
}

async function aqua(
  assetIn: string,
  assetOut: string,
  amount: string,
  split: boolean,
) {
  const result = await request(
    "https://amm-api.aqua.network/api/external/v2/find-path" +
      (split ? "-split" : "") +
      "/",
    {
      token_in_address: assetIn,
      token_out_address: assetOut,
      amount,
      slippage: "0.005",
    },
  );
  assert(result.success);
  if (split) assert.equal(String(result.amount_in), amount);
  const legs = (split ? result.stages.flat() : [result]).map(
    (r: { share?: number; pools: string[]; tokens_addresses: string[] }) => ({
      share: r.share,
      pools: r.pools,
      path: r.tokens_addresses,
    }),
  );
  return { out: BigInt(split ? result.amount_out_net : result.amount), legs };
}

async function direct(assetIn: string, assetOut: string, amount: string) {
  const { value, ledger, host } = await read(
    router,
    "router_get_amounts_out",
    sc(BigInt(amount), { type: "i128" }),
    xdr.ScVal.scvVec([address(assetIn), address(assetOut)]),
  );
  assert.equal(String(value[0]), amount);
  return { out: BigInt(value[1]), ledger, host };
}

async function aggregator(assetIn: string, assetOut: string, amount: string) {
  const response = await request(
    "https://api.soroswap.finance/quote?network=mainnet",
    {
      assetIn,
      assetOut,
      amount,
      tradeType: "EXACT_IN",
      protocols: ["soroswap", "aqua", "sushi", "comet", "curve", "sdex"],
    },
    { Authorization: "Bearer " + apiKey },
  );
  const legs = response.routePlan?.map(
    (x: {
      percent: string;
      swapInfo?: { protocol: string; path: string[] };
    }) => ({
      percent: x.percent,
      protocol: x.swapInfo?.protocol,
      path: x.swapInfo?.path,
    }),
  );
  return { out: BigInt(response.amountOut), platform: response.platform, legs };
}

const precision = Number((await read(oracle, "decimals")).value);
const { value, ledger, host } = await read(
  oracle,
  "lastprice",
  xdr.ScVal.scvVec([
    sc("Stellar", { type: "symbol" }),
    address(eur.contractId(network)),
  ]),
);
const price = BigInt(value.price),
  unit = 10n ** BigInt(precision);
assert(price > 0n);
const timestamp = Number(value.timestamp);
const reference = {
  oracle,
  host,
  ledger,
  price,
  precision,
  timestamp,
  pair: "USDC per EURC",
};
const rows = [];
for (const [from, to] of [
  [usd, eur],
  [eur, usd],
])
  for (const size of [1000, 10000, 50000]) {
    const input = BigInt(size) * scale;
    const fair = from === usd ? (input * unit) / price : (input * price) / unit;
    const args = [
      from.contractId(network),
      to.contractId(network),
      String(input),
    ] as const;
    const venues: Record<string, () => Promise<{ out: bigint }>> = {
      sdex: () => sdex(from, to, size),
      aquarius: () => aqua(...args, false),
      aquariusSplit: () => aqua(...args, true),
      soroswapDirect: () => direct(...args),
    };
    if (apiKey) venues.soroswapFull = () => aggregator(...args);
    const quotes = await Promise.all(
      Object.entries(venues).map(async ([venue, fetchQuote]) => {
        const start = Date.now();
        try {
          const quote = await fetchQuote();
          assert(quote.out > 0n);
          const costBps =
            Number(((fair - quote.out) * 1_000_000n) / fair) / 100;
          return {
            venue,
            ...quote,
            costBps,
            deviationOver100Bps: Math.abs(costBps) > 100,
            latencyMs: Date.now() - start,
          };
        } catch (e) {
          const status = String(e).match(/HTTP \d{3}/)?.[0] ?? "unavailable";
          console.warn(venue, status);
          return { venue, status };
        }
      }),
    );
    const ageSeconds = now() - timestamp;
    const row = {
      from: from.toString(),
      to: to.toString(),
      input,
      fair,
      observedAt: now(),
      ageSeconds,
      stale: ageSeconds < 0 || ageSeconds > 600,
      quotes,
    };
    rows.push(row);
    console.log(
      from.code,
      size,
      quotes.map((x) => ("out" in x ? x.costBps : x.status)),
    );
    if (apiKey) await delay(1050);
  }
const snapshot = {
  version: 1,
  network,
  startedAt,
  finishedAt: new Date().toISOString(),
  router,
  reference,
  aggregator: apiKey ? "requested" : "disabled-missing-key",
  rows,
};
const data =
  JSON.stringify(
    snapshot,
    (_, v) => (typeof v === "bigint" ? v.toString() : v),
    2,
  ) + "\n";
if (apiKey && data.includes(apiKey))
  throw Error("unexpected secret in response");
const hash = createHash("sha256").update(data).digest("hex");
const name = "mainnet-" + startedAt.replace(/[:.]/g, "-") + ".json";
const file = "evidence/benchmarks/" + name;
writeFileSync(file, data, { flag: "wx" });
writeFileSync(file + ".sha256", hash + "  " + name + "\n", { flag: "wx" });
console.log(file, hash);
if (rows.some((r) => r.quotes.some((q) => !("out" in q)))) process.exitCode = 1;
