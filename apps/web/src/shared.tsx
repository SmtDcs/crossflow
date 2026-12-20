import { config, decimal } from "@crossflow/protocol";
import type { ReactNode } from "react";
import proof from "./data/settled-6353051.json";
import market from "./data/mainnet-2026-12-20T17-33-42-763Z.json";
export { proof, market };
export const receipt = proof.receipt;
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
  return <pre tabIndex={0}>{JSON.stringify(data, null, 2)}</pre>;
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
