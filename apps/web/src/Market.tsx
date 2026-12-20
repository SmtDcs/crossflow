import { useState } from "react";
import { config, counterfactual, decimal } from "@crossflow/protocol";
import {
  Badge,
  Details,
  Heading,
  proof,
  market,
  venues,
  fmt,
  money,
  type Row,
} from "./shared";
import ClearingFlowDiagram, { Billets } from "./ClearingFlowDiagram";
const reference = market.reference;
const stamp =
  new Date(reference.timestamp * 1000).toISOString().slice(11, 19) + " UTC";
const best = (r: Row) =>
  r.quotes.reduce((a, b) => (BigInt(a.out) > BigInt(b.out) ? a : b));
function legs(q: Row["quotes"][number]) {
  if (q.legs) return q.legs.map((l) => l.path.length - 1).join(" + ");
  return String((q.path?.length ?? 0) + 1);
}
export default function Market({ embedded = false }: { embedded?: boolean }) {
  const [direction, setDirection] = useState(0),
    [size, setSize] = useState(2),
    [percent, set] = useState(100);
  const row = market.rows[(direction ? 0 : 3) + size],
    winner = best(row),
    to = row.to.slice(0, 4);
  const result = counterfactual(BigInt(row.fair), BigInt(winner.out), percent);
  const rate = Number(reference.price) / 10 ** reference.precision;
  return (
    <>
      {!embedded && (
        <>
          <section className="hero">
            <div>
              <h2>Mainnet quotes</h2>
              <p>
                We compared five venues across six orders. The best quote for
                50,000 EURC fell 11.95% below the Reflector reference.
              </p>
            </div>
            <div className="stamp">
              <Badge>Recorded Mainnet</Badge>
              <span>20 DEC 2026 · 17:33 UTC</span>
            </div>
          </section>
          <section className="metrics">
            {[
              [5, "50K EURC → USDC"],
              [2, "50K USDC → EURC"],
            ].map(([idx, label]) => (
              <div key={idx}>
                <label>{label}</label>
                <strong className="loss">
                  {fmt(best(market.rows[+idx]).costBps)} <small>bps</small>
                </strong>
                <span>Best-venue loss</span>
              </div>
            ))}
            <div>
              <label>Reflector reference</label>
              <strong className="ref">
                {fmt(rate, 5)} <small>USDC/EURC</small>
              </strong>
              <span>Mainnet DEX · {stamp}</span>
            </div>
            <div>
              <label>User wallet gas</label>
              <strong className="gain">
                0.0000000 <small>XLM</small>
              </strong>
              <span>Verified Testnet · {proof.ledger}</span>
            </div>
          </section>
        </>
      )}
      {embedded ? (
        <>
          <h2>Estimate direct-match savings</h2>
          <p>
            Adjust how much of an order clears directly between two treasuries
            versus routing the remainder through the best live venue in the
            snapshot.
          </p>
        </>
      ) : (
        <Heading title="Clearing simulator" tag="Simulated">
          <a href="#settle">Inspect settlement ↗</a>
        </Heading>
      )}
      <section className="model">
        <div className="controls">
          <div className="group">
            <label>Direction</label>
            <div className="choices">
              {["EURC → USDC", "USDC → EURC"].map((l, i) => (
                <button
                  key={l}
                  aria-pressed={direction === i}
                  onClick={() => setDirection(i)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="group">
            <label>Ticket size</label>
            <div className="choices">
              {["1K", "10K", "50K"].map((l, i) => (
                <button
                  key={l}
                  aria-pressed={size === i}
                  onClick={() => setSize(i)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="slider">
            <label htmlFor="flow">Matched flow</label>
            <input
              type="range"
              min="0"
              max="100"
              id="flow"
              style={{
                background: `linear-gradient(to right, var(--green) ${percent}%, #14171420 ${percent}%)`,
              }}
              value={percent}
              onChange={(e) => set(+e.target.value)}
            />
            <output>{percent}%</output>
          </div>
        </div>
        <div className="model-body">
          {embedded ? (
            <ClearingFlowDiagram row={row} percent={percent} />
          ) : (
            <Billets assets={[row.from.slice(0, 4), to]} percent={percent} />
          )}
          <aside aria-live="polite">
            <div
              className={"savings " + (result.savings < 0n ? "loss" : "gain")}
            >
              <span>
                {result.savings > 0n
                  ? "You keep"
                  : result.savings < 0n
                    ? "You lose"
                    : "No change"}
              </span>
              <div>
                <strong>
                  {result.savings > 0n ? "+" : ""}
                  {fmt(Number(result.savings) / 1e7, 2)}
                </strong>{" "}
                {to}
              </div>
              compared to {venues[winner.venue]} on a{" "}
              {fmt(Number(decimal(row.input)), 0)} {row.from.slice(0, 4)}{" "}
              ticket.
            </div>
            <dl>
              <dt>Best quote</dt>
              <dd>{money(winner.out)}</dd>
              <dt>Model output</dt>
              <dd>{money(result.output)}</dd>
              <dt>Difference</dt>
              <dd>{money(result.savings)}</dd>
            </dl>
            <p>
              This estimate uses the read-only Reflector rate for matched flow.
              The treasuries agree on the actual rate.
            </p>
          </aside>
        </div>
      </section>
      {!embedded && (
        <>
          {" "}
          <Heading title="Venue comparison" tag="Recorded Mainnet">
            <span className="mono">
              Reflector · {fmt(rate, 5)} USDC/EURC · {stamp}
            </span>
          </Heading>
          <div className="ledger overflow-x-auto" tabIndex={0}>
            <table className="min-w-[680px]">
              <thead>
                <tr>
                  <th>Venue</th>
                  <th>Output · {to}</th>
                  <th>Spread · bps</th>
                  <th>Route legs</th>
                  <th>Latency</th>
                </tr>
              </thead>
              <tbody>
                {[...row.quotes]
                  .sort((a, b) => a.costBps - b.costBps)
                  .map((q) => (
                    <tr key={q.venue} className={winner === q ? "best" : ""}>
                      <td>
                        {venues[q.venue]} {winner === q && <b>BEST</b>}
                      </td>
                      <td>{money(q.out)}</td>
                      <td className={q.costBps > 0 ? "loss" : "gain"}>
                        {fmt(q.costBps, 2)}
                      </td>
                      <td>{legs(q)}</td>
                      <td>{q.latencyMs} ms</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}{" "}
      <div className="notes">
        <Details label="Methodology & snapshot">
          <p>
            30 indicative Mainnet quotes across six tickets. Spread equals the
            shortfall from Reflector output divided by that output, multiplied
            by 10,000 and truncated to two decimals. A negative spread beats
            reference. Route legs count swaps per path. Quotes span different
            ledgers and exclude network fees.
          </p>
          <p>
            At {percent}% matched, the model assigns {percent}% of the ticket
            the reference rate and leaves the balance at the full-ticket quote
            rate. It rounds the combined output down to seven decimals once. The
            residual is never re-quoted or traded.
          </p>
          <p>SHA-256</p>
          <code>{config.checksum}</code>
        </Details>
        <Details label="Reflector contracts · read-only">
          {Object.entries(config.reflector).map(([net, ids]) => (
            <div key={net}>
              <p>{net} · Stellar DEX</p>
              <code>{ids.dex}</code>
              <p>{net} · Fiat FX</p>
              <code>{ids.fx}</code>
            </div>
          ))}
          <p>
            Only Mainnet DEX supplied this comparison. Oracles have no pricing
            authority or custody in settlement.
          </p>
        </Details>
        <Details label="When direct matching helps">
          <p>
            One snapshot cannot establish durable savings. If opposing demand is
            absent, the matched share is zero. If executable routes beat the
            agreed cross after fees, prefer those routes. The Testnet proof uses
            two keys under one test harness. Commercial liquidity and
            independent wallet execution remain unproven.
          </p>
        </Details>
      </div>
    </>
  );
}
