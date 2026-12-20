import { useState, useEffect } from "react";

import { config } from "@crossflow/protocol";
import Market from "./Market";
import Settle from "./Settle";
import { Receipts, Security } from "./Proofs";
import { Copy, Mark, short } from "./shared";
import { base, api } from "./api";

const tabs = ["Settle", "Receipts", "Market", "Security"];
const hashes = ["#settle", "#receipts", "#market", "#security"];
export default function Desk() {
  const [route, routeTo] = useState(location.hash),
    [error, report] = useState(""),
    [wallet, setWallet] = useState(""),
    [open, toggle] = useState(false),
    [pending, wait] = useState(false),
    [status, setStatus] = useState("Relayer offline");
  const [protocol, setProtocol] = useState(30);
  const current = Math.max(0, hashes.indexOf(route.split("/")[0]));
  useEffect(() => {
    const onHash = () => {
      routeTo(location.hash);
      window.scrollTo(0, 0);
      toggle(false);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!base) return;
    async function ping() {
      try {
        const info = await api<{
          protocol: number;
          contract: string;
          passphrase: string;
          relayer: string | null;
        }>("config");
        if (
          info.contract !== config.contract ||
          info.passphrase !== config.passphrase
        ) {
          report("Wrong coordinator network or contract.");
          setStatus("Relayer offline");
          return;
        }
        setProtocol(info.protocol);
        setStatus(info.relayer ? "Relayer online" : "Read-only");
      } catch {
        setStatus("Relayer offline");
      }
    }
    void ping();
    const timer = setInterval(ping, 15000);
    return () => clearInterval(timer);
  }, []);
  async function connect(id: string) {
    wait(true);
    report("");
    try {
      const kit = await import("./wallet");
      if (id) setWallet(await kit.connect(id));
      else {
        await kit.disconnect();
        setWallet("");
      }
      toggle(false);
    } catch (e) {
      toggle(false);
      report(
        e instanceof Error
          ? e.message
          : "Connection failed. Check Testnet access and SEP-43 support, then retry.",
      );
    } finally {
      wait(false);
    }
  }
  const mode = (
    <span className="mode" data-connected={!!wallet}>
      {wallet ? "Wallet connected" : "Demo preview"}
    </span>
  );
  return (
    <div className="desk">
      <header>
        <div className="masthead">
          <div className="mast wrap">
            <a className="logo" href="/">
              <Mark />
              CrossFlow
            </a>
            <a className="overview" href="/">
              ← Overview
            </a>
            <div className="networks">
              <span>Testnet · Protocol {protocol}</span>
              <Copy value={config.contract} label="Contract">
                Contract {config.contract.slice(0, 4)}…
                {config.contract.slice(-4)}
              </Copy>
              <span
                className="coordinator"
                data-online={status !== "Relayer offline"}
                role="status"
              >
                {status}
              </span>
              {mode}
            </div>
            <div
              className="wallet"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  toggle(false);
                  e.currentTarget.querySelector("button")?.focus();
                }
              }}
            >
              <button
                className="walletbtn"
                aria-busy={pending}
                aria-expanded={open}
                onClick={() => toggle(!open)}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="M17 8V6H4C1 6 1 3 4 3H15V6M2 4V16H17V13M18 9H12V13H18Z" />
                </svg>
                {pending
                  ? "Checking…"
                  : wallet
                    ? short(wallet)
                    : "Connect wallet"}{" "}
                <span>⌄</span>
              </button>
              {open && (
                <div className="menu">
                  {wallet ? (
                    <button disabled={pending} onClick={() => connect("")}>
                      Disconnect
                    </button>
                  ) : (
                    Object.entries({
                      varial: "Freighter / Varial",
                      klever: "Klever",
                      scopuly: "Scopuly",
                    }).map(([k, v]) => (
                      <button
                        key={k}
                        disabled={pending}
                        onClick={() => connect(k)}
                      >
                        {v}
                      </button>
                    ))
                  )}
                  <p>
                    {pending ? "Checking wallet…" : "Stellar Testnet · SEP-43"}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
        <nav className="wrap" aria-label="Clearing desk">
          <div className="routes">
            {tabs.map((t, i) => (
              <a
                href={hashes[i]}
                key={i}
                aria-current={i === current ? "page" : undefined}
              >
                {t}
              </a>
            ))}
            <i
              aria-hidden="true"
              style={{ transform: `translateX(${current * 100}%)` }}
            />
          </div>
          {mode}
        </nav>
      </header>
      {error && (
        <div className="banner" role="alert">
          <div className="wrap flex items-center justify-between gap-3">
            {error}
            <button onClick={() => report("")}>Dismiss</button>
          </div>
        </div>
      )}
      <main className="wrap enter" key={current}>
        {current !== 0 && <h1 className="sr-only">{tabs[current]}</h1>}
        {
          [
            <Settle
              key={route}
              report={report}
              status={status}
              wallet={wallet}
            />,
            <Receipts report={report} />,
            <Market />,
            <Security />,
          ][current]
        }
      </main>
      <footer className="wrap">
        <span>CrossFlow · Stellar FX clearing</span>
        <span>Experimental · Testnet execution only</span>
      </footer>
    </div>
  );
}
