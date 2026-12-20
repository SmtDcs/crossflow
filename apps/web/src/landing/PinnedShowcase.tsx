import { useEffect, useRef, useState } from "react";
import { decimal } from "@crossflow/protocol";
import { market, venues, fmt, proof, receipt, txLink } from "../shared";
import trees from "../data/trees.json";

const chapters = [
  [
    "The 11.95% fracture.",
    "A treasury sells 50,000 EURC. Even the highest quote leaves 6,363.06 USDC on the table against Reflector. The chart measures each route’s shortfall in basis points.",
    "Mainnet · 20 Dec 2026",
  ],
  [
    "Opposing flows converge.",
    "A needs euros. B needs dollars. Both lock in 213 USDC for every 200 EURC, with a 120-ledger window and a zero fee. The two transfers settle together.",
    "Testnet · Matched terms",
  ],
  [
    "Independent V2 auth trees.",
    "Each wallet signs the same settlement and authorizes exactly one debit. The relayer pays the network fee from its own balance. Both treasury sequences stay unchanged.",
    "Testnet · Soroban V2",
  ],
  [
    "Verified on ledger 6353051.",
    "Two test accounts exchanged Circle assets in one transaction. The signed benchmark hash binds the same five-venue snapshot you can explore below.",
    "Testnet · Confirmed",
  ],
];
function Fracture() {
  const quotes = market.rows[5].quotes;
  const max = Math.max(...quotes.map((q) => q.costBps));
  return (
    <div className="bars">
      {quotes.map((q, i) => (
        <div key={q.venue}>
          <div>
            {venues[q.venue]}
            <span>{fmt(q.costBps)} bps</span>
          </div>
          <div className="track">
            <div
              style={{
                width: (q.costBps / max) * 100 + "%",
                animationDelay: i * 75 + "ms",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
function Convergence() {
  const [side, select] = useState(0);
  return (
    <div className="convergence">
      <div className="switcher">
        {["A", "B"].map((letter, i) => (
          <button
            key={letter}
            aria-pressed={side === i}
            onClick={() => select(i)}
          >
            Treasury {letter}
          </button>
        ))}
      </div>
      <svg
        viewBox="0 0 540 230"
        aria-label="Opposing USDC and EURC flows converge at zero fee"
        role="img"
      >
        {[0, 1].map((i) => (
          <g
            key={i}
            transform={i ? "rotate(180 270 115)" : ""}
            fill="none"
            stroke={side === i ? "#51d9aa" : "#bac7c3"}
          >
            {Array.from({ length: 17 }, (_, j) => (
              <path
                key={j}
                opacity=".55"
                d={`M0 ${25 + 4 * j} C115 ${25 + 4 * j} 103 ${183 - 7 * j} 256 115`}
              />
            ))}
            <path
              className="pulse"
              d="M0 57 C115 57 103 127 256 115"
              strokeWidth="4"
              strokeDasharray="10 270"
            />
          </g>
        ))}
        <g transform="translate(270 115)" fill="none" stroke="#4bdfad">
          <circle r="96" fill="#111417" />
          <g className="spin">
            {Array.from({ length: 48 }, (_, i) => (
              <ellipse
                key={i}
                rx="92"
                ry="62"
                transform={`rotate(${3.75 * i})`}
                strokeWidth=".8"
              />
            ))}
          </g>
          <text
            fill="currentColor"
            stroke="none"
            textAnchor="middle"
            fontSize="27"
            y="9"
          >
            0 BPS
          </text>
        </g>
        <g fontSize="20" fill="currentColor">
          <text x="0" y="128">
            USDC → EURC
          </text>
          <text x="540" y="110" textAnchor="end">
            EURC → USDC
          </text>
        </g>
      </svg>
      <div aria-live="polite">
        {side ? "10.00 EURC → 10.65 USDC" : "10.65 USDC → 10.00 EURC"}
      </div>
      <div>
        N/D = {receipt.price_num}/{receipt.price_den} · fee_bps ={" "}
        {receipt.fee_bps}
      </div>
    </div>
  );
}
function Trees() {
  return (
    <div className="auth">
      {trees.map(({ owner, root }, i) => (
        <div key={owner}>
          <span>Wallet {i ? "B" : "A"} · V2</span>
          <div>
            └ {root.function}
            <div>
              └ SAC.{root.calls[0].function}
              <br />
              {i ? "10.00 EURC → A" : "10.65 USDC → B"}
            </div>
          </div>
          <span>0.0000000 XLM</span>
        </div>
      ))}
      <div>
        Relayer · Network fee <span>{decimal(proof.fee)} XLM</span>
      </div>
    </div>
  );
}
function Confirmed() {
  return (
    <div className="confirmed">
      <div>10.65 USDC ↔ 10.00 EURC</div>
      {Object.entries({
        Ledger: proof.ledger,
        Transaction: proof.hash.slice(0, 8) + "…" + proof.hash.slice(-5),
        "Benchmark SHA-256": receipt.benchmark_hash.slice(0, 8) + "…",
        "User gas": "0.0000000 XLM",
      }).map(([key, v]) => (
        <div key={key}>
          {key}
          <span>{v}</span>
        </div>
      ))}
      <div>
        <a href={txLink(proof.hash)}>Horizon Testnet ↗</a>
        <a href="/app#receipts">Verify live →</a>
      </div>
    </div>
  );
}

const panels = [Fracture, Convergence, Trees, Confirmed];
function Chapter({ index }: { index: number }) {
  const Panel = panels[index];
  const [title, body, stamp] = chapters[index];
  return (
    <article className="chapter">
      <div>
        <div className="eyebrow">Stage 0{index + 1} / 04</div>
        <h2>{title}</h2>
        <p>{body}</p>
      </div>
      <div className="telemetry">
        <div className="eyebrow">
          <span>CF — 0{index + 1}</span>
          {stamp}
        </div>
        <Panel />
      </div>
    </article>
  );
}
export default function PinnedShowcase() {
  const [stage, activate] = useState(0);
  const container = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const measure = () => {
      const box = container.current!.getBoundingClientRect();
      const panel = pin.current!;
      const span = box.height - panel.offsetHeight;
      if (!panel.offsetHeight || span <= 0) return;
      // Anchor scroll positions round to whole pixels, while section bounds are fractional.
      const offset = parseFloat(getComputedStyle(panel).top) - box.top;
      activate(Math.max(0, Math.min(3, Math.floor((4 * (offset + 2)) / span))));
    };
    measure();
    addEventListener("scroll", measure, { passive: true });
    addEventListener("resize", measure);
    return () => {
      removeEventListener("scroll", measure);
      removeEventListener("resize", measure);
    };
  }, []);
  return (
    <section id="mechanism" className="vault" ref={container}>
      <div className="pinned" ref={pin}>
        <div className="wrap">
          <div className="chapters">
            <div className="eyebrow">02 / How it works</div>
            {chapters.map(([title], i) => (
              <a
                key={title}
                aria-label={`0${i + 1} ${title}`}
                href={"#stage-" + i}
                aria-current={i === stage ? "step" : undefined}
              >
                0{i + 1}
              </a>
            ))}
          </div>
          <Chapter key={stage} index={stage} />
        </div>
      </div>
      {chapters.map(([title], i) => (
        <div key={title} id={"stage-" + i} className="stage-anchor">
          <div className="wrap">
            <Chapter index={i} />
          </div>
        </div>
      ))}
    </section>
  );
}
