import { Asset, Horizon, Keypair, Networks, rpc } from "@stellar/stellar-sdk";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

export const network = Networks.TESTNET;
export const horizon = new Horizon.Server(
  "https://horizon-testnet.stellar.org",
);
export const server = new rpc.Server("https://soroban-testnet.stellar.org");
assert.equal((await server.getNetwork()).passphrase, network);
assert.equal((await horizon.root()).network_passphrase, network);
export const assets = [
  new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"),
  new Asset("EURC", "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO"),
];
export const [usdc, eurc] = assets.map((a) => a.contractId(network));
assert.equal(usdc, "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA");
assert.equal(eurc, "CCUUDM434BMZMYWYDITHFXHDMIVTGGD6T2I5UKNX5BSLXLW7HVR4MCGZ");
mkdirSync(".tools", { recursive: true, mode: 0o700 });
const path = ".tools/wallets.json";
const roles = ["sponsor", "relayer", "a", "b"] as const;
if (!existsSync(path))
  writeFileSync(
    path,
    JSON.stringify(
      Object.fromEntries(roles.map((k) => [k, Keypair.random().secret()])),
    ),
    { flag: "wx", mode: 0o600 },
  );
const raw = JSON.parse(readFileSync(path, "utf8"));
export const [sponsor, relayer, a, b] = roles.map((role) =>
  Keypair.fromSecret(raw[role]),
);
export const accounts = Object.fromEntries(
  roles.map((role, i) => [role, [sponsor, relayer, a, b][i].publicKey()]),
);
assert.equal(new Set(Object.values(accounts)).size, 4);
export function record(name: string, data: unknown) {
  writeFileSync(
    "evidence/testnet/" + name + ".json",
    JSON.stringify(
      data,
      (_, v) =>
        v instanceof Uint8Array
          ? Buffer.from(v).toString("hex")
          : typeof v === "bigint"
            ? v.toString()
            : v,
      2,
    ) + "\n",
    { flag: "wx" },
  );
}
