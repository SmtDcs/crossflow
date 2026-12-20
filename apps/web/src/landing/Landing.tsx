import { useEffect, useState } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { Mark, proof, txLink } from "../shared";
import Market from "../Market";
import { Security } from "../Proofs";
import FlowFieldCanvas from "./FlowFieldCanvas";
import PinnedShowcase from "./PinnedShowcase";
import "./landing.css";

const sections = {
  problem: "Problem",
  mechanism: "How it works",
  simulator: "Simulator",
  security: "Security",
};
function LandingNav() {
  const [expanded, set] = useState(false);
  return (
    <header
      className="topbar"
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
    >
      <div className="wrap">
        <a className="logo" href="#start" onClick={() => set(false)}>
          <Mark />
          CrossFlow
        </a>
        <nav
          id="sections"
          aria-label="Overview"
          className={expanded ? "expanded" : ""}
        >
          {Object.entries(sections).map(([id, name]) => (
            <a key={id} href={"#" + id} onClick={() => set(false)}>
              {name}
            </a>
          ))}
        </nav>
        <a className="launch" href="/app">
          Launch Desk <span>→</span>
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

function OpenDesk() {
  return (
    <a className="draw" href="/app">
      Open Clearing Desk <span>→</span>
    </a>
  );
}
function HeroSection() {
  return (
    <section id="start" className="cover">
      <FlowFieldCanvas />
      <div className="wrap cover-inner">
        <div className="thesis">
          <div className="eyebrow">
            <b /> Atomic FX clearing · Stellar
          </div>
          <h1>
            <span>Clear</span> <span>without</span>{" "}
            <span>
              <i>the slip.</i>
            </span>
          </h1>
        </div>
        <div className="cover-foot">
          <a className="cue eyebrow" href="#problem">
            <span>↓</span>Scroll
          </a>
          <div className="pitch">
            <p>
              Two treasuries swapped USDC and EURC with zero user gas on Stellar
              Testnet. On Mainnet, the best quote for 50,000 EURC fell 11.95%
              below reference.
            </p>
            <OpenDesk />
          </div>
        </div>
        <a className="proof-strip" href="/app#receipts">
          <span>
            <b /> Testnet ledger {proof.ledger}
          </span>
          <span>10.65 USDC ↔ 10.00 EURC</span>
          <span>0.0000000 XLM</span>
          <span aria-hidden="true">↗</span>
        </a>
      </div>
    </section>
  );
}
function AboutStatement() {
  return (
    <section className="wrap statement" id="problem">
      <div className="eyebrow">01 / The problem</div>
      <h2>
        On 20 December 2026, the best of five Mainnet quotes for 50,000 EURC
        fell <em>1,194.91 bps</em> short of reference. That’s about{" "}
        <em>6,363 USDC.</em> A treasury selling 50,000 USDC in the other
        direction faced a <em>180.43 bps</em> shortfall.
      </h2>
    </section>
  );
}
const facts = [
  [
    "1,194.9",
    "bps",
    "50K EURC → USDC",
    "Soroswap Full Aggregator led five quotes across Soroswap, Aquarius and SDEX.",
  ],
  [
    "180.4",
    "bps",
    "50K USDC → EURC",
    "Aquarius Split led the reverse route. Soroswap Full quoted 352.7 bps.",
  ],
  [
    "0.0000000",
    "XLM",
    "User gas",
    "Neither treasury spent XLM or advanced its sequence on Testnet ledger 6353051.",
  ],
  [
    "10.65 ↔ 10.00",
    "",
    "USDC ↔ EURC",
    "Circle Testnet assets exchanged at 213 / 200 with a 0 bps fee.",
  ],
  [
    "0",
    "custody",
    "Direct transfers",
    "No pool, vault, token allowance or admin rescue key.",
  ],
  [
    "18 / 18",
    "",
    "Contract errors covered",
    "13 Rust tests cover every error code. Two reverts are recorded on Testnet.",
  ],
];
function KpiGridSection() {
  return (
    <section className="wrap facts">
      <div className="intro">
        <h2>
          What if the two <i>met directly?</i>
        </h2>
        <p>
          Each treasury already holds the currency the other needs. They agree
          on one rate and sign two exact debits. Soroban moves both balances
          directly between wallets through Stellar Asset Contracts, or neither
          moves.
        </p>
        <OpenDesk />
      </div>
      <div className="numbers">
        {facts.map(([number, unit, label, detail], i) => (
          <article key={label}>
            <span className="eyebrow">{label}</span>
            <div className={i < 2 ? "loss" : "gain"}>
              {number} <small>{unit}</small>
            </div>
            <p>{detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
function SimulatorSection() {
  return (
    <section className="wrap gallery" id="simulator">
      <div className="eyebrow">03 / Simulator · 20 DEC 2026 · 17:33 UTC</div>
      <h2>
        How much <i>could cross?</i>
      </h2>
      <Market embedded />
    </section>
  );
}
function SecuritySection() {
  return (
    <section className="wrap gallery" id="security">
      <div className="eyebrow">04 / Security · Non-custodial</div>
      <h2>
        The limits of <i>a signature.</i>
      </h2>
      <Security embedded />
    </section>
  );
}
function LandingFooter() {
  return (
    <footer className="closing">
      <div className="wrap">
        <h2>
          Inspect the ledger.
          <br />
          <i>Verify every signature.</i>
        </h2>
        <a className="launch" href="/app">
          Launch Clearing Desk <span>→</span>
        </a>
        <div>
          <span>CrossFlow · Experimental · Testnet execution only</span>
          <a href={txLink(proof.hash)}>Horizon Testnet ↗</a>
          <a
            href={
              "https://stellar.expert/explorer/testnet/contract/" +
              proof.contract
            }
          >
            StellarExpert contract ↗
          </a>
          <a href="#start">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
export default function Landing() {
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | undefined;
    function setup() {
      lenis?.destroy();
      if (!motion.matches)
        lenis = new Lenis({
          autoRaf: true,
          lerp: 0.13,
          anchors: true,
          allowNestedScroll: true,
        });
    }
    setup();
    motion.addEventListener("change", setup);
    return () => {
      lenis?.destroy();
      motion.removeEventListener("change", setup);
    };
  }, []);
  return (
    <div className="landing">
      <LandingNav />
      <main>
        <HeroSection />
        <AboutStatement />
        <KpiGridSection />
        <PinnedShowcase />
        <SimulatorSection />
        <SecuritySection />
      </main>
      <LandingFooter />
    </div>
  );
}
