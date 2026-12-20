import { useSyncExternalStore } from "react";
const narrow = matchMedia("(max-width: 660px)");
function subscribe(update: () => void) {
  narrow.addEventListener("change", update);
  return () => narrow.removeEventListener("change", update);
}
import { fmt, venues, type Row } from "./shared";
const strands = Array.from({ length: 11 }, (_, i) => i - 5);
export default function ClearingFlowDiagram({
  row,
  percent,
}: {
  row: Row;
  percent: number;
}) {
  const mobile = useSyncExternalStore(subscribe, () => narrow.matches);
  const isA = row.from.startsWith("USDC");
  const max = Math.max(...row.quotes.map((q) => q.costBps));
  return (
    <div className="diagram">
      <svg
        viewBox={mobile ? "0 0 440 512" : "0 0 810 264"}
        role="img"
        aria-label={`Treasuries A and B clear ${percent}% at zero spread against the model rate. Alternative venue costs in basis points.`}
      >
        <defs>
          <pattern
            id="grid"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r=".85" fill="#14171A" opacity=".13" />
          </pattern>
          <pattern
            id="stripe"
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <path d="M0 0V4" stroke="currentColor" opacity=".4" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
        <g className="svg-label">
          <text x="24" y="26">
            OPPOSING FLOWS
          </text>
          <text x="338" y="26" textAnchor="middle">
            ATOMIC CROSS
          </text>
          <g transform={mobile ? "translate(-413 257)" : undefined}>
            <text x="548" y="26">
              EXTERNAL ROUTES
            </text>
            <text x="786" y="26" textAnchor="end">
              BPS
            </text>
          </g>
        </g>
        {[0, 1].map((i) => {
          const y = i ? 192 : 84,
            active = i === Number(!isA);
          return (
            <g key={i} color={active ? "var(--green)" : "#4A5158"}>
              <g
                fill="none"
                stroke="currentColor"
                className="stream"
                opacity={0.12 + percent * 0.008}
              >
                {strands.map((k) => (
                  <path
                    key={k}
                    strokeWidth=".85"
                    d={`M185 ${y + k * 3} C235 ${y + k * 3} 253 ${134 + k * 2.6} 304 ${134 + k * 2.6}`}
                  />
                ))}
              </g>
              <rect
                x="24"
                y={y - 32}
                width="161"
                height="64"
                fill={active ? "#E6F2EE" : "#FAF9F6"}
                stroke="currentColor"
                strokeOpacity={active ? 1 : 0.52}
              />
              <rect
                x="24"
                y={y - 32}
                width="8"
                height="64"
                fill="url(#stripe)"
              />
              <text
                x="45"
                y={y - 6}
                fill="currentColor"
                fontSize="15"
                fontWeight="600"
              >
                Treasury {i ? "B" : "A"}
              </text>
              <text
                x="45"
                y={y + 16}
                fill="currentColor"
                className="mono"
                fontSize="14"
              >
                {i ? "EURC → USDC" : "USDC → EURC"}
              </text>
              <circle cx="185" cy={y} r="3.7" fill="currentColor" />
            </g>
          );
        })}
        {mobile && (
          <path
            className="stream"
            d="M338 251 V254 Q338 261 331 261 H78 Q70 261 70 269 V467"
            stroke="var(--red)"
            strokeDasharray="4 3"
            strokeWidth={1 + (3 * (100 - percent)) / 100}
            opacity=".75"
            fill="none"
          />
        )}
        <g transform={mobile ? "translate(-413 257)" : undefined}>
          {row.quotes.map((q, i) => {
            const y = 58 + i * 38,
              good = q.costBps < 0;
            return (
              <g key={q.venue} color={good ? "var(--green)" : "var(--red)"}>
                <path
                  className="stream"
                  d={
                    mobile
                      ? `M483 ${y} H533`
                      : `M405 134 C461 134 476 ${y} 533 ${y}`
                  }
                  stroke="currentColor"
                  strokeDasharray="4 3"
                  strokeWidth={1 + (3 * (100 - percent)) / 100}
                  opacity={0.58 + (Math.abs(q.costBps) / max) * 0.33}
                  fill="none"
                />
                <circle cx="533" cy={y} r="3.2" fill="currentColor" />
                <text x="548" y={y + 5} fontSize="13.6" fontWeight="500">
                  {venues[q.venue]}
                </text>
                <text
                  x="786"
                  y={y + 5}
                  textAnchor="end"
                  fill="currentColor"
                  className="mono"
                  fontSize="14"
                >
                  {fmt(q.costBps)}
                </text>
                <path d={`M548 ${y + 15}H786`} stroke="#14171A" opacity=".17" />
              </g>
            );
          })}
        </g>
        <g transform="translate(338 134)" stroke="var(--green)" fill="none">
          <circle r="68" fill="#FAF9F6" />
          <circle r="64" strokeWidth=".6" />
          {Array.from({ length: 48 }, (_, i) => (
            <ellipse
              key={i}
              rx="63"
              ry="44"
              transform={`rotate(${i * 3.75})`}
              strokeWidth=".56"
              opacity=".66"
            />
          ))}
          <circle r="43" fill="#E6F2EE" />
          <circle r="39.5" strokeWidth=".65" />
          <g fill="var(--green)" stroke="none" textAnchor="middle">
            <text className="mono" y="5" fontSize="32">
              0
            </text>
            <text className="svg-label" y="23">
              BPS
            </text>
          </g>
        </g>
        <text
          x="338"
          y="225"
          textAnchor="middle"
          fontWeight="600"
          fontSize="14"
        >
          CrossFlowSettlement
        </text>
        <text
          x="338"
          y="244"
          textAnchor="middle"
          className="mono"
          fontSize="12"
          fill="var(--green)"
        >
          SAC ↔ SAC · 0 XLM user fee
        </text>
      </svg>
    </div>
  );
}
