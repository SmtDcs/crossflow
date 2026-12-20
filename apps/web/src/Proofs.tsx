import { useState } from "react";
import { decimal } from "@crossflow/protocol";
import {
  Heading,
  Copy,
  userGas,
  Details,
  Json,
  proof,
  receipt,
  txLink,
  Badge,
  type Report,
} from "./shared";
import { verifyLive } from "./api";
import replay from "./data/AlreadyFilled-6353052.json";
import invalid from "./data/InvalidBenchmark-6353050.json";
import deploy from "./data/deployment-6352771.json";
import download from "./data/settled-6353051.json?url";
import committed from "./data/mainnet-2026-12-20T17-33-42-763Z.json?url";
export function Receipts({ report }: { report: Report }) {
  const [result, show] = useState("");
  const [latency, setLatency] = useState(0);
  async function verify() {
    report("");
    const start = performance.now();
    show("Checking");
    try {
      show(await verifyLive());
      setLatency(Math.round(performance.now() - start));
    } catch (e) {
      show("Unavailable");
      report((e as Error).message);
    }
  }
  return (
    <>
      <section className="verification dark-panel">
        <div>
          <div className="eyebrow">Verified settlement</div>
          <h2>
            {decimal(receipt.usdc_sold)} USDC <span>↔</span>{" "}
            {decimal(receipt.eurc_sold)} EURC
          </h2>
          <p>
            Confirmed on Stellar Testnet ledger {proof.ledger}. Both treasury
            wallets stayed at {userGas} XLM.
          </p>
        </div>
        <div className="verify-tool">
          <button
            className="primary"
            disabled={result === "Checking"}
            onClick={verify}
          >
            {result === "Checking"
              ? "Checking Testnet…"
              : "Verify live on Horizon Testnet"}
          </button>
          <div role="status">
            {result && <Badge>{result}</Badge>}
            {result.startsWith("Live") && (
              <span> Confirmed · {latency} ms</span>
            )}
          </div>
        </div>
        <div className="actions">
          <a href={download} download="settled-6353051.json">
            Download JSON ↓
          </a>
          <a href={txLink(proof.hash)}>Horizon ↗</a>
          <a href={"https://stellar.expert/explorer/testnet/tx/" + proof.hash}>
            StellarExpert ↗
          </a>
        </div>
      </section>
      <article className="statement">
        <div className="heading">
          <h2>Clearing statement</h2>
          <code className="extra">
            {new Date(+receipt.timestamp * 1000).toUTCString()}
          </code>
        </div>
        <dl className="ids">
          {Object.entries({
            Transaction: proof.hash,
            Contract: proof.contract,
            "Settlement ID": receipt.settlement_id,
            "Treasury A intent": receipt.intent_a_id,
            "Treasury B intent": receipt.intent_b_id,
            "Benchmark SHA-256": receipt.benchmark_hash,
          }).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                <span>{v}</span>
                <Copy label={k} value={v} />
              </dd>
            </div>
          ))}
        </dl>
        <p>
          Both signatures bind the same five-venue{" "}
          <a href={committed} download>
            20 Dec 2026, 17:33 UTC Mainnet snapshot ↓
          </a>{" "}
          shown in Market. Reflector quoted 1.06502 USDC per EURC. The signed
          rate is 1.065 USDC per EURC, encoded on-chain as 213/200.
        </p>
        <div className="ledger overflow-x-auto" tabIndex={0}>
          <table className="min-w-[680px]">
            <thead>
              <tr>
                <th>Circle Testnet</th>
                <th>Gross</th>
                <th>Fee</th>
                <th>Net</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>A → B · USDC</td>
                <td>{decimal(receipt.usdc_sold)}</td>
                <td>{decimal(receipt.usdc_fee)}</td>
                <td>{decimal(receipt.usdc_received)}</td>
              </tr>
              <tr>
                <td>B → A · EURC</td>
                <td>{decimal(receipt.eurc_sold)}</td>
                <td>{decimal(receipt.eurc_fee)}</td>
                <td>{decimal(receipt.eurc_received)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="ledger overflow-x-auto" tabIndex={0}>
          <table className="min-w-[680px]">
            <thead>
              <tr>
                <th>Account</th>
                <th>XLM before → after</th>
                <th>Sequence before → after</th>
              </tr>
            </thead>
            <tbody>
              {proof.before.map((b, i) => (
                <tr key={i}>
                  <td>{["Treasury A", "Treasury B", "Relayer"][i]}</td>
                  <td>
                    {b.balances.XLM} → {proof.after[i].balances.XLM}
                  </td>
                  <td>
                    {b.sequence} → {proof.after[i].sequence}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Both treasury sequences remained unchanged. Relayer fee ·{" "}
          <code>{decimal(proof.fee)} XLM</code>
        </p>
      </article>
      <Details label="Decoded SAC transfer events">
        <Json data={proof.events.slice(0, 2)} />
      </Details>
      <Details label="V2 credentials">
        <Json data={proof.credentials} />
      </Details>
      <Details label="Envelope, result & metadata XDR">
        <Json
          data={{
            envelope: proof.envelope,
            result: proof.result,
            meta: proof.meta,
          }}
        />
      </Details>
      <Details label="Contract deployment">
        <Json data={deploy} />
      </Details>
    </>
  );
}
export function Security({ embedded = false }: { embedded?: boolean }) {
  return (
    <>
      <Heading title="Confirmed on-chain reverts" tag="Verified Testnet" />
      <div className="reverts">
        {[replay, invalid].map((p) => (
          <section className="dark-panel" key={p.hash}>
            <h3>
              {p.name} <span>#{p.code}</span>
            </h3>
            <p>
              {p.code === 9
                ? "The contract rejected a second attempt to settle the same two orders."
                : "The transaction passed 32 zero bytes as the benchmark hash. The contract rejected it."}
            </p>
            <code>{p.simulationError}</code>
            <p>
              Ledger {p.ledger} ·{" "}
              <a href={txLink(p.hash)}>
                Horizon · {p.hash.slice(0, 8)}…{p.hash.slice(-6)} ↗
              </a>
            </p>
            <Details label="Failed transaction & diagnostics">
              <Json data={p} />
            </Details>
          </section>
        ))}
      </div>
      <Heading title="Relayer authority" tag="Verified Testnet" />
      <div className="overflow-x-auto" tabIndex={0}>
        <table className="matrix">
          <thead>
            <tr>
              <th className="gain">Can</th>
              <th className="loss">Cannot</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Choose whether and when to submit</td>
              <td>Extend either signed deadline</td>
            </tr>
            <tr>
              <td>Pay fees and consume its own sequence</td>
              <td>Spend a treasury’s XLM or use its sequence</td>
            </tr>
            <tr>
              <td>Relay both approved transfers atomically</td>
              <td>Replace a recipient, amount, fee or benchmark hash</td>
            </tr>
            <tr>
              <td>Withhold an order until it expires</td>
              <td>Custody funds, replay a fill or cancel for an owner</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="policies">
        <section>
          <Heading title="Signature checks" tag="Simulated" />
          <p>
            Each V2 signature binds a network, owner, nonce, expiration and
            invocation tree. The client reconstructs the settle call and the
            exact SAC debit. The server checks both signatures and enforces
            authorization in simulation before relay. Simulation cannot
            guarantee inclusion.
          </p>
        </section>
        <section>
          <Heading title="Trustline requirements" tag="Horizon preflight" />
          <p>
            The desk checks the Circle issuer, full authorization, selling
            liabilities and remaining buy limit. CAP-0073 cannot create a
            sponsored trustline during settlement. Establish trustlines
            separately before signing.{" "}
            <a href={embedded ? "/app#settle" : "#settle"}>Run live checks ↗</a>
          </p>
        </section>
        <section>
          <Heading title="Why no passive vault?" tag="Oracle policy" />
          <p>
            Reflector supplies a read-only comparison. A stale price could leave
            passive liquidity providers selling at an outdated rate. CrossFlow
            V1 holds no deposits. Both owners sign the rate and the smallest
            amount they will accept.
          </p>
        </section>
        <section>
          <Heading title="Contract tests" tag="Local Rust suite" />
          <p>
            13/13 tests passed across all 18 contract error codes. Property
            tests cover conservation. Pausing, expiry, cancellation, fees,
            replay protection and minimum outputs are checked independently of
            the two recorded reverts.
          </p>
          <Details label="Error code index · 18">
            <ol className="list-decimal pl-6">
              {"Paused InvalidMarket InvalidOwner InvalidRecipient InvalidAmount InvalidWindow NotYetValid Expired AlreadyFilled Cancelled InvalidPrice FeeExceeded MinOutputViolation ArithmeticOverflow InsufficientReplayTTL InvalidConfig AlreadyCancelled InvalidBenchmark"
                .split(" ")
                .map((c) => (
                  <li key={c}>{c}</li>
                ))}
            </ol>
          </Details>
        </section>
      </div>
    </>
  );
}
