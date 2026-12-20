import { useEffect, useState } from "react";
import {
  clear,
  decimal,
  units,
  preflight,
  type Proposal,
  type Side,
} from "@crossflow/protocol";
import {
  Badge,
  Heading,
  Json,
  proof,
  receipt,
  txLink,
  short,
  type Report,
} from "./shared";
import { api } from "./api";
import trees from "./data/trees.json";
type Link = { id: string; token: string };
type Checks = Awaited<ReturnType<typeof preflight>>;
const demo = {
  a: receipt.owner_a,
  b: receipt.owner_b,
  usdc: decimal(receipt.usdc_sold),
  eurc: decimal(receipt.eurc_sold),
};
const sides = ["a", "b"] as const;
function fromHash() {
  const [, id, token] = location.hash.split("/");
  return /^[0-9a-f-]{36}$/.test(id) && /^[a-f0-9]{64}$/.test(token)
    ? { id, token }
    : null;
}
export default function Settle({
  report,
  wallet,
  status,
}: {
  report: Report;
  wallet: string;
  status: string;
}) {
  const [order, edit] = useState(demo),
    [checks, setChecks] = useState<Partial<Record<Side, Checks>>>({});
  const [link, select] = useState<Link | null>(fromHash),
    [tokens, save] = useState<Record<Side, string>>();
  const [match, setMatch] = useState<Proposal>(),
    [busy, setBusy] = useState(""),
    [copied, copy] = useState("");
  const active = !!match || !!link;
  useEffect(() => {
    if (!link || status === "Offline") return;
    let stopped = false;
    const poll = async () => {
      try {
        const p = await api<Proposal>("matches/" + link.id, link.token);
        if (stopped) return;
        const { a, b, usdc, eurc } = p.terms;
        setMatch(p);
        edit({ a, b, usdc: decimal(usdc), eurc: decimal(eurc) });
        if (p.hash) clearInterval(timer);
      } catch (e) {
        if (!stopped) {
          report((e as Error).message);
          clearInterval(timer);
          setMatch(undefined);
        }
      }
    };
    const timer = setInterval(poll, 6000);
    void poll();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [link, status]);
  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    report("");
    try {
      await action();
    } catch (e) {
      report(
        e instanceof Error
          ? e.message
          : "Wallet rejected SEP-43 signing. Retry with a supported wallet.",
      );
    } finally {
      setBusy("");
    }
  }
  function update(next: typeof demo) {
    edit(next);
    setChecks({});
  }
  function amounts() {
    return clear(units(order.usdc), units(order.eurc));
  }
  let price: ReturnType<typeof amounts> | undefined;
  try {
    price = amounts();
  } catch {}
  async function check(s: Side) {
    const { StrKey } = await import("./address");
    const address = order[s];
    if (!StrKey.isValidEd25519PublicKey(address))
      throw Error("Enter a valid Testnet G-address.");
    const { netA, netB } = amounts();
    const result = await preflight(
      address,
      s === "a" ? "USDC" : "EURC",
      s === "a" ? netB : netA,
      s === "a" ? netA : netB,
    );
    setChecks((prev) => ({ ...prev, [s]: result }));
  }
  async function create() {
    amounts();
    const p = await api<Proposal & { tokens: Record<Side, string> }>(
      "matches",
      undefined,
      {
        ...order,
        usdc: String(units(order.usdc)),
        eurc: String(units(order.eurc)),
      },
    );
    save(p.tokens);
    select({ id: p.id, token: p.tokens[wallet === order.b ? "b" : "a"] });
  }
  async function act(submit: boolean) {
    if (!link || !match) return;
    const payload = submit
      ? {}
      : { signedEntry: await (await import("./wallet")).sign(match) };
    const view = await api<Proposal>(
      "matches/" + link.id + (submit ? "/submit" : "/signatures"),
      link.token,
      payload,
    );
    setMatch({ ...match, ...view });
  }
  return (
    <>
      <Heading
        title="Two-party settlement"
        tag={active ? "Simulated" : "Testnet draft"}
      >
        <button disabled={active || !!busy} onClick={() => update(demo)}>
          Use demo addresses
        </button>
      </Heading>
      <p>
        Choose two Circle Testnet balances. Each owner signs the full exchange
        and a single debit. The demo accounts are available for read-only
        checks.
      </p>
      <div className="tickets">
        {sides.map((s) => {
          const a = s === "a",
            asset = a ? "usdc" : "eurc",
            buy = a ? "EURC" : "USDC",
            result = checks[s],
            net = price ? decimal(a ? price.netA : price.netB) : "—";
          return (
            <section key={s}>
              <div className="flex items-center justify-between">
                <h3>Treasury {s.toUpperCase()}</h3>
                <code>
                  {asset.toUpperCase()} → {buy}
                </code>
              </div>
              <label htmlFor={s}>Testnet G-address</label>
              <textarea
                id={s}
                rows={2}
                spellCheck={false}
                value={order[s]}
                disabled={active || !!busy}
                onChange={(e) =>
                  update({ ...order, [s]: e.target.value.trim() })
                }
              />
              <label htmlFor={asset}>Sell · {asset.toUpperCase()}</label>
              <input
                id={asset}
                inputMode="decimal"
                value={order[asset]}
                disabled={active || !!busy}
                onChange={(e) => update({ ...order, [asset]: e.target.value })}
              />
              <dl>
                <dt>Net output · {buy}</dt>
                <dd>{net}</dd>
                <dt>min_output</dt>
                <dd>{net}</dd>
              </dl>
              <div className="actions">
                <button
                  disabled={!!busy}
                  onClick={() => run(s, () => check(s))}
                >
                  {busy === s ? "Checking…" : "Check on Horizon"}
                </button>
                {wallet && !active && (
                  <button
                    disabled={!!busy}
                    onClick={() => update({ ...order, [s]: wallet })}
                  >
                    Use wallet
                  </button>
                )}
              </div>
              {result && (
                <div className="check">
                  <Badge>Live Horizon</Badge>{" "}
                  {result.ready ? "Ready" : "Blocked"}
                  {result.exists && (
                    <>
                      <p>
                        {result.xlm} XLM · {result.sponsored} sponsored reserves
                      </p>
                      {(["USDC", "EURC"] as const).map((c) => (
                        <p key={c}>
                          {c} ·{" "}
                          {result.lines[c].authorized
                            ? "authorized"
                            : result.lines[c].exists
                              ? "restricted"
                              : "missing"}{" "}
                          ·{" "}
                          {c === result.sell
                            ? "sellable " + result.lines[c].available
                            : "buy capacity " + result.lines[c].remaining}
                        </p>
                      ))}
                    </>
                  )}
                  {result.issues.map((x) => (
                    <p key={x} className="loss">
                      {x}
                    </p>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <div className="terms">
        USDC/EURC · N/D {price ? price.num + " / " + price.den : "—"}{" "}
        <span>fee_bps = 0</span>
        <span>Deadline · {match?.terms.deadline ?? "start ledger + 120"}</span>
      </div>
      <div className="actions">
        <Badge>{status === "Offline" ? "Unavailable" : status}</Badge>
        {!active && (
          <button
            disabled={!!busy || status === "Offline" || !price}
            className="primary"
            onClick={() => run("create", create)}
          >
            {busy === "create" ? "Simulating…" : "Create Testnet match"}
          </button>
        )}
        {active && (
          <button
            disabled={!!busy}
            onClick={() => {
              select(null);
              save(undefined);
              setMatch(undefined);
              update(demo);
              copy("");
              history.replaceState(null, "", "#settle");
            }}
          >
            Reset ticket
          </button>
        )}
      </div>
      {status === "Read-only" && (
        <p>
          The coordinator can simulate matches and verify authorizations.
          Relayer submission is disabled.
        </p>
      )}
      {status === "Offline" && (
        <p>
          Coordinator offline. Run <code>pnpm dev</code> locally for live
          two-wallet SEP-43 signing and Relayer submission; Horizon preflight
          checks and the verified settlement below work independently.
        </p>
      )}
      {match && (
        <section className="paper">
          <h3>Match · {short(match.id)}</h3>
          <p>
            Expires {new Date(match.expiresAt).toLocaleTimeString()} or at the
            ledger deadline, whichever comes first. Share each private link only
            with its owner.
          </p>
          <div className="actions">
            {sides.map((s) => (
              <div key={s}>
                {s.toUpperCase()} · {match.signed[s] ? "Signed" : "Pending"}{" "}
                {tokens && (
                  <button
                    onClick={() =>
                      run("copy", async () => {
                        await navigator.clipboard.writeText(
                          location.origin +
                            location.pathname +
                            "#settle/" +
                            match.id +
                            "/" +
                            tokens[s],
                        );
                        copy(s);
                      })
                    }
                  >
                    {copied === s
                      ? "Copied"
                      : "Copy " + s.toUpperCase() + " link"}
                  </button>
                )}
              </div>
            ))}
          </div>
          <p>
            Benchmark SHA-256 · <code>{match.terms.benchmark}</code>
          </p>
          <p>
            Signing as Treasury {match.side?.toUpperCase()} ·{" "}
            {match.side && order[match.side]}
          </p>
          <div className="actions">
            <button
              disabled={
                status === "Offline" ||
                !!busy ||
                !match.side ||
                wallet !== order[match.side] ||
                match.signed[match.side]
              }
              onClick={() => run("sign", () => act(false))}
            >
              Sign V2 authorization
            </button>
            <button
              disabled={
                !!busy ||
                !match.signed.a ||
                !match.signed.b ||
                status !== "Relayer online" ||
                !!match.hash
              }
              onClick={() => run("submit", () => act(true))}
            >
              Submit via relayer
            </button>
            {match.hash && (
              <a href={txLink(match.hash)}>Submitted · check status ↗</a>
            )}
          </div>
        </section>
      )}
      <Walkthrough />
    </>
  );
}
function Walkthrough() {
  const [i, step] = useState(0);
  return (
    <>
      <Heading title={`Ledger ${proof.ledger}`} tag="Verified Testnet" />
      <div className="paper">
        <div className="choices steps">
          {[
            "01  Treasury A",
            "02  Treasury B",
            "03  Relayer",
            "04  XLM proof",
          ].map((s, j) => (
            <button key={s} aria-pressed={i === j} onClick={() => step(j)}>
              {s}
            </button>
          ))}
        </div>
        {i < 2 ? (
          <>
            <h3>V2 authorization · {i ? "B" : "A"}</h3>
            <p>
              The owner signed settle and one nested transfer. This tree was
              decoded from the confirmed envelope.
            </p>
            <Json data={trees[i]} />
          </>
        ) : i === 2 ? (
          <>
            <h3>Relayer-source submission</h3>
            <p>
              After enforcing simulation, the relayer signed the transaction and
              paid {decimal(proof.fee)} XLM.
            </p>
            <code>{proof.before[2].owner}</code>
            <p>
              Sequence · {proof.before[2].sequence} → {proof.after[2].sequence}
            </p>
          </>
        ) : (
          <>
            <h3>Zero user gas</h3>
            {proof.before.slice(0, 2).map((b, j) => (
              <p key={j}>
                {j ? "B" : "A"} · {b.balances.XLM} →{" "}
                {proof.after[j].balances.XLM} XLM · sequence {b.sequence} →{" "}
                {proof.after[j].sequence}
              </p>
            ))}
            <a href="#receipts">Inspect the receipt ↗</a>
          </>
        )}
      </div>
    </>
  );
}
