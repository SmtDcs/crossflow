import { useEffect, useRef, useState } from "react";
import {
  Mark,
  userGas,
  proof,
  receipt,
  txLink,
  money,
  market,
  venues,
  fmt,
} from "../shared";
import filled from "../data/AlreadyFilled-6353052.json";
import invalid from "../data/InvalidBenchmark-6353050.json";
import Market from "../Market";
import ChamberScene from "./ChamberScene";
import "./landing.css";

function LandingNav() {
  const [expanded, set] = useState(false);
  return (
    <header
      className="topbar"
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
      onClick={(e) => {
        if ((e.target as Element).closest("a")) set(false);
      }}
    >
      <div className="measure">
        <a className="logo" href="#start">
          <Mark />
          CrossFlow
        </a>
        <nav
          id="sections"
          aria-label="Overview"
          className={expanded ? "expanded" : ""}
        >
          <a href="#evidence">Evidence</a>
          <a href="#simulator">Simulator</a>
          <a href="/app">Desk</a>
        </nav>
        <a className="launch" href="/app">
          Launch Desk
        </a>
        <button
          className="toggle"
          aria-controls="sections"
          aria-expanded={expanded}
          aria-label="Menu"
          onClick={() => set(!expanded)}
        >
          {expanded ? "×" : "☰"}
        </button>
      </div>
    </header>
  );
}

function Evidence() {
  const row = market.rows[5];
  const rate =
    Number(market.reference.price) / 10 ** market.reference.precision;
  return (
    <section id="evidence" className="measure">
      <div className="ledger-head">
        <h2>Live Mainnet quote comparison</h2>
        <time dateTime="2026-12-20T17:33:42.763Z">20 Dec 2026 · 17:33 UTC</time>
      </div>
      <p>
        We sampled all five Stellar Mainnet venues for 50,000 EURC → USDC
        against the read-only Reflector mid-rate ({fmt(rate, 5)} USDC per EURC,
        or {money(row.fair)} USDC unrounded).
      </p>
      <table aria-label="Recorded Mainnet quotes for 50,000 EURC">
        <thead>
          <tr>
            <th>Venue</th>
            <th>Output · USDC</th>
            <th>Shortfall · bps</th>
            <th>Difference · USDC</th>
          </tr>
        </thead>
        <tbody>
          {row.quotes.map((q) => (
            <tr key={q.venue}>
              <td>{venues[q.venue]}</td>
              <td>{money(q.out)}</td>
              <td className={q.venue === "soroswapFull" ? "loss" : ""}>
                {fmt(q.costBps, 2)}
              </td>
              <td className={q.venue === "soroswapFull" ? "loss" : ""}>
                {money(BigInt(row.fair) - BigInt(q.out))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Single-snapshot indicative quotes across live ledgers. Network fees
        excluded.
      </p>
    </section>
  );
}

function Security() {
  return (
    <section id="security" className="measure grid12">
      <div>
        <h2>
          How settlement stays{" "}
          <span className="whitespace-nowrap">non-custodial</span>
        </h2>
        <p>
          Each treasury wallet signs a scoped Soroban V2 authorization that
          approves only this exchange and its exact asset debit. Stellar Asset
          Contracts transfer both assets directly between wallets in one
          transaction, or revert both if any condition fails. Both accounts must
          hold authorized trustlines beforehand, because{" "}
          <span className="whitespace-nowrap">CAP-0073</span> cannot create
          sponsored trustlines during settlement.
        </p>
        <a href="/app#security">Inspect security proofs →</a>
      </div>
      <div className="receipt paper">
        <h3>Testnet settlement · Ledger {proof.ledger}</h3>
        <dl>
          <dt>Exchange</dt>
          <dd>10.65 USDC ↔ 10.00 EURC</dd>
          <dt>User wallet gas</dt>
          <dd>{userGas} XLM</dd>
          <dt>Relayer fee</dt>
          <dd>{money(proof.fee)} XLM</dd>
        </dl>
        <pre tabIndex={0}>
          {JSON.stringify(
            {
              settlement_id: receipt.settlement_id,
              intent_a_id: receipt.intent_a_id,
              intent_b_id: receipt.intent_b_id,
              benchmark_hash: receipt.benchmark_hash,
              user_xlm_before: proof.before
                .slice(0, 2)
                .map((a) => a.balances.XLM),
              user_xlm_after: proof.after
                .slice(0, 2)
                .map((a) => a.balances.XLM),
            },
            null,
            2,
          )}
        </pre>
        <a href={txLink(proof.hash)}>Verify on Horizon ↗</a>
        <h3>Rejected transactions</h3>
        {[filled, invalid].map((r) => (
          <a className="revert" href={txLink(r.hash)} key={r.hash}>
            <span>
              {r.name} <b>#{r.code}</b>
            </span>
            <span>
              {r.hash.slice(0, 8)}…{r.hash.slice(r === filled ? -6 : -5)} ↗
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

export default function Landing() {
  const landing = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = landing.current!.querySelectorAll(
      "#evidence tbody tr, #simulator, #security .receipt",
    );
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove("awaiting");
        observer.unobserve(entry.target);
      }
    });
    items.forEach((item) => {
      item.classList.add("awaiting");
      observer.observe(item);
    });
    return () => observer.disconnect();
  }, []);
  return (
    <div className="landing" ref={landing}>
      <LandingNav />
      <main>
        <ChamberScene />
        <Evidence />
        <section id="simulator" className="measure">
          <Market embedded />
        </section>
        <Security />
      </main>
      <footer className="measure">
        <span>CrossFlow · Experimental · Testnet execution only</span>
        <a href="/app">Launch Desk →</a>
        <a href={txLink(proof.hash)}>Horizon Testnet ↗</a>
        <a
          href={
            "https://stellar.expert/explorer/testnet/contract/" + proof.contract
          }
        >
          StellarExpert ↗
        </a>
      </footer>
    </div>
  );
}
