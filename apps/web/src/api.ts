import { config, failover } from "@crossflow/protocol";
import { proof, txLink } from "./shared";
export const base = (
  import.meta.env.VITE_COORDINATOR_URL ||
  (import.meta.env.DEV ? "http://127.0.0.1:8787" : "")
).replace(/\/$/, "");
export async function api<T>(
  path: string,
  token?: string,
  body?: object,
): Promise<T> {
  if (!base) throw Error("No coordinator configured.");
  const r = await fetch(base + "/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(body ? 45000 : 6000),
    redirect: "error",
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Coordinator request failed.");
  return data;
}
export async function verifyLive() {
  let r;
  try {
    r = await fetch(txLink(proof.hash), {
      cache: "no-store",
      signal: AbortSignal.timeout(7500),
    });
  } catch {}
  if (r?.ok) {
    const tx = await r.json();
    if (
      tx.successful !== true ||
      tx.ledger !== proof.ledger ||
      tx.source_account !== proof.before[2].owner ||
      tx.hash !== proof.hash
    )
      throw Error("Horizon record mismatch. Verification failed.");
    return "Live Horizon";
  }
  return failover(
    async (url) => {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTransaction",
          params: { hash: proof.hash },
        }),
        signal: AbortSignal.timeout(5500),
      });
      const { result } = await response.json();
      // Exact envelope equality also checks the transaction source.
      if (
        result?.status !== "SUCCESS" ||
        result.ledger !== proof.ledger ||
        result.envelopeXdr !== proof.envelope
      )
        throw Error();
      return "Live RPC";
    },
    async () => {
      throw Error(
        "Horizon and RPC could not confirm this transaction. Historical records may be pruned.",
      );
    },
  );
}
