import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { config } from "@crossflow/protocol";
import Market from "./Market";
import Settle from "./Settle";
import { Receipts, Security } from "./Proofs";
import { Mark, short } from "./shared";
import { base, api } from "./api";
import "./style.css";
const tabs = ["Market Evidence", "Settle", "Receipts", "Security Proofs"];
const hashes = ["#market", "#settle", "#receipts", "#security"];
function App() {
  const [route, routeTo] = useState(location.hash),
    [error, report] = useState(""),
    [wallet, setWallet] = useState(""),
    [open, toggle] = useState(false),
    [pending, wait] = useState(false),
    [status, setStatus] = useState("Offline");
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
          contract: string;
          passphrase: string;
          relayer: string | null;
        }>("config");
        if (
          info.contract !== config.contract ||
          info.passphrase !== config.passphrase
        ) {
          report("Wrong coordinator network or contract.");
          setStatus("Offline");
          return;
        }
        setStatus(info.relayer ? "Relayer online" : "Read-only");
      } catch {
        setStatus("Offline");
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
  return (
    <>
      <header>
        <div className="mast wrap">
          <a className="logo" href="#market">
            <Mark />
            CrossFlow
          </a>
          <div className="networks">
            <span>Mainnet Quotes · Read-Only</span>
            <span>Testnet Settlement · Protocol 30</span>
          </div>
          <div className="wallet">
            <button
              className="walletbtn"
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
              {wallet ? short(wallet) : "Connect wallet"} <span>⌄</span>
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
        <nav className="wrap">
          {tabs.map((t, i) => (
            <a
              href={hashes[i]}
              key={i}
              aria-current={i === current ? "page" : undefined}
            >
              {t}
            </a>
          ))}
          <span className="mode">
            {wallet ? "Wallet connected" : "Judge mode"}
          </span>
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
      <main className="wrap">
        {
          [
            <Market />,
            <Settle
              key={route}
              report={report}
              status={status}
              wallet={wallet}
            />,
            <Receipts report={report} />,
            <Security />,
          ][current]
        }
      </main>
      <footer className="wrap">
        <span>CrossFlow · Stellar FX clearing</span>
        <span>Experimental · Testnet execution only</span>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
