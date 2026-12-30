import { useEffect, useState } from "react";
import { aboveMarket, marketRate } from "@crossflow/protocol";

/** A free, read-only price without a key: three sources have to agree, and it is written on Stellar's test network. */
const SOURCE = "https://gethalley.up.railway.app/v1/price";
type Price = { note: string; tx: string; at: string; validUntil: string };

/** The market of this minute next to the rate that both sides are about to sign. Without a price it shows nothing. */
export function LiveRate({
  signed,
}: {
  signed?: { num: bigint; den: bigint };
}) {
  const [price, setPrice] = useState<Price>();
  useEffect(() => {
    const stop = new AbortController();
    const load = () =>
      fetch(SOURCE, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : undefined))
        .then(setPrice)
        .catch(() => {});
    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      stop.abort();
      clearInterval(timer);
    };
  }, []);
  const market =
    price && Date.parse(price.validUntil) > Date.now()
      ? marketRate(price.note)
      : null;
  if (!signed || !market || !price) return null;
  const bps = aboveMarket(signed, market);
  const gap = (Math.abs(bps) / 100).toFixed(2);
  return (
    <p className="live-rate" role="status">
      The market pays {(Number(market.num) / Number(market.den)).toFixed(4)}{" "}
      USDC for 1 EURC right now.{" "}
      {bps === 0
        ? "This rate is the same."
        : `This rate is ${gap}% better for Treasury ${bps > 0 ? "B" : "A"}.`}{" "}
      <a
        href={"https://stellar.expert/explorer/testnet/tx/" + price.tx}
        target="_blank"
        rel="noreferrer"
      >
        See the price on Stellar
      </a>
    </p>
  );
}
