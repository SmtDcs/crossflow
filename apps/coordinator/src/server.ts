import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { readFileSync } from "node:fs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import {
  config,
  maxAmount,
  preflight,
  type Proposal,
  type Side,
} from "@crossflow/protocol";
import { Diagnostic, stellar, verify, type Entry } from "./stellar.ts";
const read = (name: string) =>
  readFileSync(
    new URL("../../../evidence/" + name + ".json", import.meta.url),
    "utf8",
  );
const snapshot = read("benchmarks/mainnet-2026-12-20T17-33-42-763Z");
if (createHash("sha256").update(snapshot).digest("hex") !== config.checksum)
  throw Error("Benchmark checksum mismatch.");
const evidence = {
  settled: JSON.parse(read("testnet/settled-6352782")),
  deployment: JSON.parse(read("testnet/deployment-6352771")),
  alreadyFilled: JSON.parse(read("testnet/AlreadyFilled-6352783")),
  invalidBenchmark: JSON.parse(read("testnet/InvalidBenchmark-6352781")),
};
const address = z
  .string()
  .length(56)
  .refine((v) => StrKey.isValidEd25519PublicKey(v));
const amount = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((v) => v.length <= 19 && /^\d+$/.test(v) && BigInt(v) <= maxAmount);
const order = z.strictObject({
  a: address,
  b: address,
  usdc: amount,
  eurc: amount,
});
const account = z.strictObject({
  address,
  sell: z.enum(["USDC", "EURC"]),
  amount: amount.default("1"),
  minimum: amount.default("1"),
});
const nonce = () => randomBytes(32).toString("hex");
type Match = {
  view: Proposal;
  tokens: Record<Side, string>;
  entries: Record<Side, Entry>;
  auth: Partial<Record<Side, Entry>>;
};
export function createServer(key?: Keypair, chain = stellar, now = Date.now) {
  const app = Fastify({ logger: false, bodyLimit: 16384 });
  const matches = new Map<string, Match>();
  const source = key?.publicKey() ?? evidence.settled.before[2].owner;
  let sending = false;
  app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ],
    methods: ["GET", "POST"],
  });
  app.addHook("onRequest", async (_req, res) => {
    res.header("cache-control", "no-store");
  });
  app.setErrorHandler((e, _req, res) => {
    if (e instanceof Diagnostic)
      return res.code(e.status).send({ error: e.message });
    if (e instanceof z.ZodError || (e instanceof Error && "statusCode" in e))
      return res.code(400).send({
        error:
          "Invalid request. Check addresses and positive base-unit amounts.",
      });
    return res.code(502).send({ error: "Unable to complete Testnet request." });
  });
  app.get("/v1/health", async () => ({
    ok: true,
    network: config.network,
    readOnly: !key,
  }));
  app.get("/v1/config", async () => ({
    ...config,
    relayer: key?.publicKey() ?? null,
  }));
  app.get("/v1/benchmarks/latest", async () => ({
    snapshot: JSON.parse(snapshot),
    checksum: config.checksum,
  }));
  app.get("/v1/evidence", async () => evidence);
  app.post("/v1/preflight", async (req) => {
    const list = z
      .union([
        account,
        z.strictObject({ accounts: z.array(account).min(1).max(2) }),
      ])
      .parse(req.body);
    return {
      accounts: await Promise.all(
        ("accounts" in list ? list.accounts : [list]).map((x) =>
          preflight(x.address, x.sell, BigInt(x.amount), BigInt(x.minimum)),
        ),
      ),
    };
  });
  function lookup(id: string, req: FastifyRequest, required = true) {
    const m = matches.get(id);
    if (!m || m.view.expiresAt <= now()) {
      matches.delete(id);
      throw new Diagnostic("Unknown or expired match.", 404);
    }
    const token = req.headers.authorization;
    const side = (["a", "b"] as const).find(
      (s) => token === "Bearer " + m.tokens[s],
    );
    if (!side && (required || token))
      throw new Diagnostic("Valid side token required.", 403);
    return { m, side: side! };
  }
  const path = "/v1/matches/:id";
  const idOf = (r: FastifyRequest) =>
    z.object({ id: z.uuid() }).parse(r.params).id;
  app.post("/v1/matches", async (req) => {
    const data = order.parse(req.body);
    if (
      data.a === data.b ||
      [data.a, data.b].some(
        (v) => v === source || v === evidence.deployment.config.fee_recipient,
      )
    )
      throw new Diagnostic(
        "Use two distinct treasury accounts separate from the relayer and fee recipient.",
      );
    for (const [id, m] of matches)
      if (m.view.expiresAt <= now()) matches.delete(id);
    if (matches.size >= 500)
      throw new Diagnostic("Desk at capacity. Retry later.", 429);
    const start = await chain.ledger();
    const terms = {
      ...data,
      start,
      deadline: start + 120,
      saltA: nonce(),
      saltB: nonce(),
      benchmark: config.checksum,
    };
    const [a, b] = await chain.record(terms, source);
    const view = {
      id: randomUUID(),
      terms,
      expiresAt: now() + 300000,
      signed: { a: false, b: false },
    };
    const tokens = { a: nonce(), b: nonce() };
    matches.set(view.id, { view, tokens, entries: { a, b }, auth: {} });
    return { ...view, tokens };
  });
  app.get(path, async (req) => {
    const { m, side } = lookup(idOf(req), req, false);
    return side
      ? { ...m.view, side, entry: m.entries[side].toXdr("base64") }
      : m.view;
  });
  app.post(path + "/signatures", async (req) => {
    const { m, side } = lookup(idOf(req), req);
    const { signedEntry } = z
      .strictObject({ signedEntry: z.string().max(12000).base64() })
      .parse(req.body);
    try {
      m.auth[side] = await verify(
        m.view.terms,
        side,
        m.entries[side],
        signedEntry,
      );
    } catch {
      throw new Diagnostic(
        "Invalid signature, owner, expiry or authorization tree.",
        403,
      );
    }
    m.view.signed[side] = true;
    return m.view;
  });
  app.post(path + "/submit", async (req) => {
    const { m } = lookup(idOf(req), req);
    z.strictObject({}).optional().parse(req.body);
    if (!key)
      throw new Diagnostic(
        "Read-only coordinator. Configure RELAYER_SECRET on the server to submit.",
        503,
      );
    if (m.view.hash) return m.view;
    if (sending || !m.auth.a || !m.auth.b)
      throw new Diagnostic(
        "Both signatures and a free relayer are required.",
        409,
      );
    sending = true;
    try {
      m.view.hash = await chain.submit(m.view.terms, [m.auth.a, m.auth.b], key);
      return m.view;
    } finally {
      sending = false;
    }
  });
  app.post("/v1/intents/cancel-prep", async (req) => {
    const { id } = z.strictObject({ id: z.uuid() }).parse(req.body);
    const { m, side } = lookup(id, req);
    const [entry] = await chain.record(m.view.terms, source, side);
    return {
      id,
      side,
      deadline: m.view.terms.deadline,
      entry: entry.toXdr("base64"),
    };
  });
  return app;
}
