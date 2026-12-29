export const config = {
  network: "Testnet",
  passphrase: "Test SDF Network ; September 2015",
  protocol: 30,
  contract: "CDWDX5V4A3G4MB7NM3KPDRNFKXE53ULNIOTMKPBJBZ3T6FPABECTLOGB",
  horizon: "https://horizon-testnet.stellar.org",
  rpc: [
    "https://soroban-testnet.stellar.org",
    "https://soroban-rpc.testnet.stellar.gateway.fm",
    "https://stellar-soroban-testnet-public.nodies.app",
  ],
  assets: {
    USDC: {
      issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      sac: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    },
    EURC: {
      issuer: "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",
      sac: "CCUUDM434BMZMYWYDITHFXHDMIVTGGD6T2I5UKNX5BSLXLW7HVR4MCGZ",
    },
  },
  reflector: {
    Mainnet: {
      dex: "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M",
      fx: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
    },
    Testnet: {
      dex: "CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP",
      fx: "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W",
    },
  },
  mainnet: {
    passphrase: "Public Global Stellar Network ; September 2015",
    horizon: "https://horizon.stellar.org",
    readOnly: true,
  },
  benchmarkFile: "mainnet-2026-12-20T17-33-42-763Z.json",
  flagship: { usdc: "106500000", eurc: "100000000" },
  checksum: "db145e8451c5325fafd6e9b2430eeb3a5784564b225f2d7fe6bd77d66aceb242",
} as const;
export type AssetCode = keyof typeof config.assets;
export type Side = "a" | "b";
export type Order = { a: string; b: string; usdc: string; eurc: string };
export type Terms = Order & {
  start: number;
  deadline: number;
  saltA: string;
  saltB: string;
  benchmark: string;
};
export type Proposal = {
  id: string;
  terms: Terms;
  expiresAt: number;
  signed: Record<Side, boolean>;
  entry?: string;
  side?: Side;
  hash?: string;
};
export function gcd(a: bigint, b: bigint) {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}
export const maxAmount = 2n ** 63n - 1n;
export function units(s: string) {
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(s))
    throw Error("Use up to seven decimal places.");
  const [w, f = ""] = s.split(".");
  return BigInt(w + f.padEnd(7, "0"));
}
export function decimal(n: bigint | string): string {
  const v = BigInt(n);
  if (v < 0n) return "-" + decimal(-v);
  return String(v / 10000000n) + "." + String(v % 10000000n).padStart(7, "0");
}
export function clear(x: bigint, y: bigint, bps = 0, minA = 1n, minB = 1n) {
  if (
    [x, y, minA, minB].some((v) => v < 1n || v > maxAmount) ||
    !Number.isInteger(bps) ||
    bps < 0 ||
    bps > 5
  )
    throw Error("Invalid amount or per-side fee.");
  const d = gcd(x, y),
    feeX = (x * BigInt(bps)) / 10000n,
    feeY = (y * BigInt(bps)) / 10000n;
  const netA = y - feeY,
    netB = x - feeX;
  if (netA < minA || netB < minB || netA + feeY !== y || netB + feeX !== x)
    throw Error("Net output below minimum or conservation failed.");
  return { num: x / d, den: y / d, netA, netB, feeX, feeY };
}
export function counterfactual(fair: bigint, out: bigint, percent: number) {
  if (
    fair <= 0n ||
    out < 0n ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100
  )
    throw Error("Invalid comparison.");
  const delta = fair - out;
  // Floor the combined output once, including when a quote beats the reference.
  const output = (out * 100n + delta * BigInt(percent)) / 100n;
  return {
    spread: Number((delta * 1000000n) / fair) / 100,
    savings: output - out,
    output,
  };
}

export async function failover<T>(
  call: (url: string) => Promise<T>,
  fallback?: () => Promise<T>,
) {
  for (const url of config.rpc) {
    try {
      return await call(url);
    } catch {
      /* try the next independent provider */
    }
  }
  if (fallback) return fallback();
  throw Error("Testnet RPC unavailable. Retry shortly.");
}

type Balance = {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  is_authorized?: boolean;
  limit?: string;
  selling_liabilities?: string;
  buying_liabilities?: string;
  sponsor?: string;
};
export type HorizonAccount = {
  account_id: string;
  balances: Balance[];
  num_sponsored: number;
  num_sponsoring: number;
};
export function inspectAccount(
  account: HorizonAccount,
  sell: AssetCode,
  amount: bigint,
  minimum: bigint,
) {
  function line(code: AssetCode) {
    const b = account.balances.find(
      (l) =>
        l.asset_code === code && l.asset_issuer === config.assets[code].issuer,
    );
    const balance = units(b?.balance ?? "0"),
      capacity = (v: bigint) => decimal(v < 0n ? 0n : v);
    return {
      exists: !!b,
      authorized: b?.is_authorized === true,
      sponsor: b?.sponsor ?? null,
      available: capacity(balance - units(b?.selling_liabilities ?? "0")),
      remaining: capacity(
        units(b?.limit ?? "0") - balance - units(b?.buying_liabilities ?? "0"),
      ),
    };
  }
  const lines = { USDC: line("USDC"), EURC: line("EURC") },
    buy = sell === "USDC" ? "EURC" : "USDC";
  const issues: string[] = [];
  for (const code of [sell, buy] as const) {
    if (!lines[code].exists)
      issues.push(
        code +
          " missing. CAP-0073 cannot sponsor trustline creation. Establish the Circle trustline separately before settlement.",
      );
    else if (!lines[code].authorized) issues.push(code + " is not authorized.");
  }
  if (lines[sell].authorized && units(lines[sell].available) < amount)
    issues.push("Insufficient " + sell + " available.");
  if (lines[buy].authorized && units(lines[buy].remaining) < minimum)
    issues.push("Insufficient " + buy + " limit.");
  return {
    address: account.account_id,
    exists: true as const,
    xlm: account.balances.find((b) => b.asset_type === "native")?.balance,
    sponsored: account.num_sponsored,
    sponsoring: account.num_sponsoring,
    lines,
    sell,
    buy,
    issues,
    ready: !issues.length,
  };
}
export async function preflight(
  address: string,
  sell: AssetCode,
  amount: bigint,
  minimum: bigint,
) {
  if (!/^G[A-Z2-7]{55}$/.test(address))
    throw Error("Enter a Stellar G-address.");
  const r = await fetch(config.horizon + "/accounts/" + address, {
    signal: AbortSignal.timeout(9000),
  });
  if (r.status === 404)
    return {
      address,
      exists: false as const,
      ready: false,
      issues: [
        "Account missing on Testnet. Create and fund or sponsor the account first.",
      ],
    };
  if (!r.ok) throw Error("Horizon Testnet unavailable.");
  const account = (await r.json()) as HorizonAccount;
  if (account.account_id !== address) throw Error("Horizon account mismatch.");
  return inspectAccount(account, sell, amount, minimum);
}

/** Dollars for one coin, with 7 decimals, such as "USDC 0.9997474 EURC 1.0668804 XLM ?". "?" means that nobody agrees on it. */
export function marketRate(note: string) {
  const words = note.split(" ");
  const usd = (coin: string) => {
    const text = words[words.indexOf(coin) + 1] ?? "";
    return /^\d+\.\d{7}$/.test(text) ? BigInt(text.replace(".", "")) : 0n;
  };
  const [num, den] = [usd("EURC"), usd("USDC")];
  return num && den ? { num, den } : null;
}
/** How far a signed rate is above the market, in hundredths of a percent. Below zero, the EURC side gets less than the market pays. */
export function aboveMarket(
  signed: { num: bigint; den: bigint },
  market: { num: bigint; den: bigint },
) {
  const fair = signed.den * market.num;
  return Number(((signed.num * market.den - fair) * 10_000n) / fair);
}
