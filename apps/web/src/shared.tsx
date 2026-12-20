import { config, decimal, units } from "@crossflow/protocol";
import { useEffect, useState, type ReactNode } from "react";
import proof from "./data/settled-6353051.json";
import market from "./data/mainnet-2026-12-20T17-33-42-763Z.json";
export { proof, market };
export const receipt = proof.receipt;
export const userGas = decimal(
  proof.before
    .slice(0, 2)
    .reduce(
      (sum, account, i) =>
        sum + units(account.balances.XLM) - units(proof.after[i].balances.XLM),
      0n,
    ),
);
export const short = (v: string) => v.slice(0, 7) + "…" + v.slice(-6);
export const fmt = (x: number, d = 1) =>
  x.toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
export function money(v: bigint | string) {
  return decimal(v).replace(/\B(?=(\d{3})+\.)/g, ",");
}
export const txLink = (hash: string) =>
  config.horizon + "/transactions/" + hash;
export const venues: Record<string, string> = {
  sdex: "SDEX",
  aquarius: "Aquarius",
  aquariusSplit: "Aquarius Split",
  soroswapDirect: "Soroswap Direct",
  soroswapFull: "Soroswap Full Aggregator",
};
export type Row = (typeof market.rows)[number];
export type Report = (message: string) => void;
export function Badge({ children }: { children: string }) {
  const tone =
    children.includes("Verified") || children.startsWith("Live")
      ? "green"
      : children === "Unavailable"
        ? "red"
        : children === "Simulated"
          ? "neutral"
          : "blue";
  return <span className={"badge " + tone}>{children}</span>;
}
export function Heading({
  title,
  tag,
  children,
}: {
  title: string;
  tag: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <h2>{title}</h2>
      <Badge>{tag}</Badge>
      <div className="extra">{children}</div>
    </div>
  );
}
export function Details({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <details>
      <summary>{label}</summary>
      {children}
    </details>
  );
}
export function Json({ data }: { data: unknown }) {
  return (
    <pre tabIndex={0}>
      {JSON.stringify(data, null, 2)
        .split(/("(?:[^"\\]|\\.)*":?)/g)
        .map((token, i) =>
          i % 2 ? (
            <span key={i} className={token.endsWith(":") ? "key" : "value"}>
              {token}
            </span>
          ) : (
            token
          ),
        )}
    </pre>
  );
}
export function Copy({
  value,
  label,
  children,
}: {
  value: string;
  label: string;
  children?: ReactNode;
}) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2200);
    return () => clearTimeout(timer);
  }, [feedback, value]);
  return (
    <button
      className="copy"
      disabled={!value}
      title={value}
      aria-label={feedback || "Copy " + label}
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setFeedback("Copied");
        } catch {
          setFeedback("Copy failed");
        }
      }}
    >
      {feedback || children || "Copy"}
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <rect x="5" y="5" width="9" height="9" rx="1" />
        <path d="M3 11H2V2H11V3" />
      </svg>
    </button>
  );
}
export function Mark() {
  return (
    <svg
      width="34"
      height="32"
      viewBox="0 0 34 32"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M0 4h12l5 6-6 7L0 4Zm34 24H22l-5-6 6-7 11 13ZM0 28 21 4h13L13 28H0Z" />
    </svg>
  );
}
