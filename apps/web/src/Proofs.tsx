import { useState } from "react";
import { decimal } from "@crossflow/protocol";
import {
  Heading,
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
  async function verify() {
    report("");
    show("Checking");
    try {
      show(await verifyLive());
    } catch (e) {
      show("Unavailable");
      report((e as Error).message);
    }
  }
  return (
    <>
      <Heading title="Clearing statement" tag="Verified Testnet">
        <a href={download} download="settled-6353051.json">
          Download JSON ↓
        </a>
      </Heading>
      <article className="paper">
        <div className="flex flex-wrap justify-between gap-4">
          <h3>Ledger {proof.ledger}</h3>
          <code>{new Date(+receipt.timestamp * 1000).toUTCString()}</code>
        </div>
        <dl className="ids">
          {Object.entries({
            transaction: proof.hash,
            contract: proof.contract,
            settlement_id: receipt.settlement_id,
            intent_a_id: receipt.intent_a_id,
            intent_b_id: receipt.intent_b_id,
            benchmark_sha256: receipt.benchmark_hash,
          }).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p>
          Both signatures bind the same five-venue{" "}
          <a href={committed} download>
            17:33 Mainnet snapshot ↓
          </a>{" "}
          shown in Market Evidence. Reflector quoted 1.06502 USDC per EURC. The
          signed rate was 213 / 200 (1.065).
        </p>
        <div className="overflow-x-auto" tabIndex={0}>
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
        <div className="actions">
          <a href={txLink(proof.hash)}>Horizon Testnet ↗</a>
          <a href={"https://stellar.expert/explorer/testnet/tx/" + proof.hash}>
            StellarExpert Testnet ↗
          </a>
        </div>
        <div className="actions">
          <button
            className="primary"
            disabled={result === "Checking"}
            onClick={verify}
          >
            Verify Live on Horizon Testnet
          </button>
          {result && <Badge>{result}</Badge>}
          {result.startsWith("Live") && (
            <span>Success, ledger and source confirmed.</span>
          )}
        </div>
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
      <div className="tickets">
        {[replay, invalid].map((p) => (
          <section key={p.hash}>
            <h3 className="loss">
              {p.name} #{p.code}
            </h3>
            <p>
              {p.code === 9
                ? "A second settlement reused filled intents. The contract rejected the replay."
                : "The transaction passed 32 zero bytes as the benchmark hash. The contract rejected it."}
            </p>
            <code>{p.simulationError}</code>
            <p>
              Ledger {p.ledger} ·{" "}
              <a href={txLink(p.hash)}>
                {p.hash.slice(0, 8)}…{p.hash.slice(-6)} ↗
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
        <table className="matrix min-w-[560px]">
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
      <Heading title="Authorization & enforcing simulation" tag="Simulated" />
      <p>
        Each V2 signature binds a network, owner, nonce, expiration and
        invocation tree. The client reconstructs the settle call and the exact
        SAC debit. The server checks both signatures and enforces authorization
        in simulation before relay. Simulation cannot guarantee inclusion.
      </p>
      <Heading title="Trustline guards" tag="Horizon preflight" />
      <p>
        The desk checks the Circle issuer, full authorization, selling
        liabilities and remaining buy limit. CAP-0073 cannot create a sponsored
        trustline during settlement. Establish trustlines separately before
        signing.{" "}
        <a href={embedded ? "/app#settle" : "#settle"}>Run live checks ↗</a>
      </p>
      <Heading title="Why no passive vault?" tag="Oracle policy" />
      <p>
        Reflector supplies a read-only comparison. A stale price could leave
        passive liquidity providers selling at an outdated rate. CrossFlow V1
        holds no deposits. Both owners sign the rate and the smallest amount
        they will accept.
      </p>
      <Heading title="Contract invariants" tag="Local Rust suite" />
      <p>
        13/13 tests passed across all 18 contract error codes. Property tests
        cover conservation. Pausing, expiry, cancellation, fees, replay
        protection and minimum outputs are checked independently of the two
        recorded reverts.
      </p>
      <Details label="Error code index">
        <ol className="list-decimal pl-6">
          {"Paused InvalidMarket InvalidOwner InvalidRecipient InvalidAmount InvalidWindow NotYetValid Expired AlreadyFilled Cancelled InvalidPrice FeeExceeded MinOutputViolation ArithmeticOverflow InsufficientReplayTTL InvalidConfig AlreadyCancelled InvalidBenchmark"
            .split(" ")
            .map((c) => (
              <li key={c}>{c}</li>
            ))}
        </ol>
      </Details>
    </>
  );
}
