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
  Copy,
  userGas,
  Json,
  proof,
  receipt,
  txLink,
  short,
  type Report,
} from "./shared";
import { api } from "./api";
import { LiveRate } from "./LiveRate";
import trees from "./data/trees.json";
type Link = { id: string; token: string };
type Checks = Awaited<ReturnType<typeof preflight>>;
function amount(value: string | bigint) {
  return decimal(value).replace(/(\.\d{2}\d*?)0+$/, "$1");
}
function displayRate(num: bigint, den: bigint) {
  const rate = Number(num) / Number(den);
  return rate < 0.0001 ? rate.toPrecision(4) : rate.toFixed(4);
}
const demo = {
  a: receipt.owner_a,
  b: receipt.owner_b,
  usdc: amount(receipt.usdc_sold),
  eurc: amount(receipt.eurc_sold),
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
  const [expanded, expand] = useState({ a: false, b: false });
  const active = !!match || !!link;
  useEffect(() => {
    if (!link || status === "Relayer offline") return;
    let stopped = false;
    const poll = async () => {
      try {
        const p = await api<Proposal>("matches/" + link.id, link.token);
        if (stopped) return;
        const { a, b, usdc, eurc } = p.terms;
        setMatch(p);
        edit({ a, b, usdc: amount(usdc), eurc: amount(eurc) });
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
    <div className="settlement">
      <div className="desk-title">
        <h1>Clearing desk</h1>
        <Badge>
          {match ? "Active match" : link ? "Match link" : "Testnet draft"}
        </Badge>
        <button disabled={active || !!busy} onClick={() => update(demo)}>
          Load demo treasuries
        </button>
      </div>
      <section className="terms dark-panel" aria-label="Two-party settlement">
        <div className="rate-row">
          <span className="ratio">
            {price ? (
              <>
                1 EURC = {displayRate(price.num, price.den)} USDC
                <span>
                  {" "}
                  · signed as {price.num.toString()}/{price.den.toString()}
                </span>
              </>
            ) : (
              "Enter two valid amounts"
            )}
          </span>
          <span>0 bps fee</span>
        </div>
        <LiveRate signed={price} />
        {sides.map((s) => {
          const a = s === "a",
            asset = a ? "usdc" : "eurc",
            buy = a ? "EURC" : "USDC",
            result = checks[s],
            net = price ? amount(a ? price.netA : price.netB) : "—";
          return (
            <section className="leg" key={s}>
              {!a && (
                <div className="connector" aria-hidden="true">
                  <span>↔</span>
                </div>
              )}
              <div className="leg-head">
                <label htmlFor={asset}>
                  Treasury {s.toUpperCase()} sends
                  <span className="sr-only">
                    {" "}
                    · Sell amount in {asset.toUpperCase()}
                  </span>
                </label>
                <span>
                  Receives {net} {buy}
                </span>
              </div>
              <div className="amount">
                <input
                  id={asset}
                  inputMode="decimal"
                  value={order[asset]}
                  disabled={active || !!busy}
                  onChange={(e) =>
                    update({ ...order, [asset]: e.target.value })
                  }
                />
                <span>{asset.toUpperCase()}</span>
              </div>
              <div className="actions preflight">
                <Copy
                  value={order[s]}
                  label={"Treasury " + s.toUpperCase() + " address"}
                >
                  {order[s].length > 12
                    ? order[s].slice(0, 4) + "…" + order[s].slice(-4)
                    : order[s] || "No address"}
                </Copy>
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
                <button
                  aria-expanded={expanded[s]}
                  aria-controls={"address-" + s}
                  onClick={() => expand({ ...expanded, [s]: !expanded[s] })}
                >
                  {expanded[s]
                    ? "Hide address"
                    : active
                      ? "View address"
                      : "Edit address"}
                </button>
              </div>
              <div className="address" id={"address-" + s} inert={!expanded[s]}>
                <div>
                  <label htmlFor={s}>
                    Testnet G-address
                    <span className="sr-only">
                      {" "}
                      for Treasury {s.toUpperCase()}
                    </span>
                  </label>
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
                </div>
              </div>
              {result && (
                <div className="check enter" role="status">
                  <Badge>Live Horizon</Badge>{" "}
                  <b className={result.ready ? "gain" : "loss"}>
                    {result.ready ? "Ready" : "Blocked"}
                  </b>
                  {result.exists && (
                    <>
                      <dl>
                        <dt>XLM balance</dt>
                        <dd>{result.xlm}</dd>
                        <dt>Sponsored reserves</dt>
                        <dd>{result.sponsored}</dd>
                      </dl>
                      {(["USDC", "EURC"] as const).map((c) => {
                        const line = result.lines[c];
                        return (
                          <dl key={c}>
                            <dt>{c} trustline</dt>
                            <dd className={line.authorized ? "gain" : "loss"}>
                              {line.authorized
                                ? "Authorized"
                                : line.exists
                                  ? "Restricted"
                                  : "Missing"}
                            </dd>
                            <dt>
                              {c === result.sell
                                ? "Selling capacity"
                                : "Buying room"}
                            </dt>
                            <dd>
                              {c === result.sell
                                ? line.available
                                : line.remaining}
                            </dd>
                          </dl>
                        );
                      })}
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
        <div className="summary">
          <dl>
            <dt>Protocol fee</dt>
            <dd>0 bps</dd>
            <dt>{match ? "Deadline" : "Settlement window"}</dt>
            <dd>{match ? "Ledger " + match.terms.deadline : "120 ledgers"}</dd>
            <dt>User wallet gas</dt>
            <dd>{userGas} XLM</dd>
          </dl>
          <p>
            Both treasuries sign the exact exchange rate and their own transfer.
            Demo accounts are read-only.
          </p>
        </div>
        {!active && (
          <button
            disabled={!!busy || status === "Relayer offline" || !price}
            className="primary"
            onClick={() => run("create", create)}
          >
            {busy === "create" ? (
              "Simulating…"
            ) : (
              <>
                Create Testnet match
                {price && (
                  <span>
                    {" "}
                    <span className="separator">· </span>
                    {order.usdc} USDC ↔ {order.eurc} EURC
                  </span>
                )}
              </>
            )}
          </button>
        )}
        {active && (
          <button
            className="primary"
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
      </section>
      {status === "Read-only" && (
        <p>
          The coordinator can simulate matches and verify authorizations.
          Relayer submission is disabled.
        </p>
      )}
      {status === "Relayer offline" && (
        <p>
          The local relayer is offline. Live Horizon preflight checks, Mainnet
          quotes, and verified Testnet receipts still work independently. Run{" "}
          <code>pnpm dev</code> locally to create and sign new Testnet matches.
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
                status === "Relayer offline" ||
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
    </div>
  );
}
function Walkthrough() {
  const [i, step] = useState(0);
  return (
    <section className="inspector paper">
      <div className="heading">
        <h2>Verified Testnet · Ledger {proof.ledger}</h2>
        <a className="extra" href="#receipts">
          Clearing statement ↗
        </a>
      </div>
      <div className="choices steps">
        {["Treasury A", "Treasury B", "Relayer", "Zero-XLM proof"].map(
          (s, j) => (
            <button key={s} aria-pressed={i === j} onClick={() => step(j)}>
              {s}
            </button>
          ),
        )}
      </div>
      <div className="inspect-body enter" key={i}>
        {i < 2 ? (
          <>
            <div>
              <h3>V2 authorization · {i ? "B" : "A"}</h3>
              <p>
                Treasury {i ? "B" : "A"} approved settlement and one transfer of{" "}
                {i ? "10.00 EURC" : "10.65 USDC"}. The confirmed transaction
                contains this authorization tree.
              </p>
              <code>
                {trees[i].root.function}
                <br />
                └─ {trees[i].root.calls[0].function} · {i ? "EURC" : "USDC"}
              </code>
            </div>
            <Json data={trees[i]} />
          </>
        ) : i === 2 ? (
          <>
            <h3>Relayer submission</h3>
            <dl>
              <dt>Fee paid</dt>
              <dd>{decimal(proof.fee)} XLM</dd>
              <dt>Source account</dt>
              <dd>{proof.before[2].owner}</dd>
              <dt>Sequence</dt>
              <dd>
                {proof.before[2].sequence} → {proof.after[2].sequence}
              </dd>
            </dl>
          </>
        ) : (
          <>
            <h3>User wallet gas · {userGas} XLM</h3>
            {proof.before.slice(0, 2).map((b, j) => (
              <dl key={j}>
                <dt>Treasury {j ? "B" : "A"}</dt>
                <dd>
                  {b.balances.XLM} → {proof.after[j].balances.XLM} XLM
                </dd>
                <dt>Sequence</dt>
                <dd>
                  {b.sequence} → {proof.after[j].sequence}
                </dd>
              </dl>
            ))}
            <a href="#receipts">Inspect the receipt ↗</a>
          </>
        )}
      </div>
    </section>
  );
}
