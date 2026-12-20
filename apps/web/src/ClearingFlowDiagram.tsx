import type { Row } from "./shared";

export default function ClearingFlowDiagram({
  row,
  percent,
}: {
  row: Row;
  percent: number;
}) {
  const gap = (100 - percent) * 0.46;
  return (
    <div className="diagram">
      <svg
        viewBox="0 0 520 204"
        role="img"
        aria-label={`${percent}% matched at reference. ${100 - percent}% at the best recorded quote.`}
      >
        <defs>
          <pattern
            id="hatch"
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <path d="M0 0V4" stroke="currentColor" opacity=".35" />
          </pattern>
        </defs>
        <path
          d="M12 103H508M260 14V191"
          stroke="currentColor"
          strokeDasharray="4 4"
          opacity=".4"
        />
        {[row.from, row.to].map((asset, i) => (
          <g
            key={asset}
            transform={`translate(${i ? 260 + gap : 84 - gap} 57)`}
          >
            <path
              d="M6 0H170L176 6V86L170 92H6L0 86V6Z"
              fill="var(--paper)"
              stroke="currentColor"
            />
            <path
              d="M0 79H176V86L170 92H6L0 86Z"
              fill="url(#hatch)"
              stroke="currentColor"
            />
            <path d="M10 9H166M10 70H166" stroke="currentColor" opacity=".18" />
            <text
              x="88"
              y="50"
              fill="currentColor"
              textAnchor="middle"
              fontSize="30"
              fontWeight="500"
            >
              {asset.slice(0, 4)}
            </text>
            {Array.from({ length: 11 }, (_, j) => (
              <path
                key={j}
                d={`M${i ? 0 : 176} ${14 + j * 5}h${(i ? 1 : -1) * (j % 5 ? 6 : 14)}`}
                stroke="currentColor"
              />
            ))}
          </g>
        ))}
        <path
          d="M260 33V171"
          stroke="var(--alloy)"
          strokeWidth="4"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - percent}
        />
        <g
          textAnchor="middle"
          fill="currentColor"
          className="mono"
          fontSize="15"
        >
          <text x="260" y="24">
            {percent}% at reference
          </text>
          <text x="260" y="191">
            {100 - percent}% at venue
          </text>
        </g>
      </svg>
    </div>
  );
}

// The compact ticket and the interactive model share a single calibrated axis.
export function Billets({
  assets,
  percent,
  compact = false,
}: {
  assets: [string, string];
  percent: number;
  compact?: boolean;
}) {
  const gap = (100 - percent) * 0.44;
  return (
    <div className="billets">
      <svg
        viewBox={compact ? "0 34 520 144" : "0 0 520 212"}
        role="img"
        aria-hidden={compact}
        aria-label={
          compact
            ? undefined
            : `${percent}% matched at reference. ${100 - percent}% at the best recorded quote.`
        }
      >
        <defs>
          <linearGradient id="steel" x2="90%" y2="40%">
            <stop stopColor="#666963" />
            <stop offset=".23" stopColor="#dadad2" />
            <stop offset=".49" stopColor="#acafa9" />
            <stop offset=".92" stopColor="#656963" />
            <stop offset="1" stopColor="#9c9f9a" />
          </linearGradient>
          <linearGradient id="brass" x2="99%" y2="22%">
            <stop stopColor="#ac9675" />
            <stop offset=".12" stopColor="#806e56" />
            <stop offset=".61" stopColor="#dcc9a8" />
            <stop offset=".83" stopColor="#f2e4c9" />
            <stop offset="1" stopColor="#ad9a7b" />
          </linearGradient>
          <pattern
            id="brush"
            width="47"
            height="5"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 0h47M6 3h18M37 3h10"
              stroke="#101210"
              strokeOpacity=".21"
              strokeWidth=".6"
            />
            <path
              d="M0 1h47M16 4h28"
              stroke="white"
              strokeOpacity=".18"
              strokeWidth=".8"
            />
          </pattern>
          <path id="face" d="M8 0H184L188 4V84L184 88H8L0 80V8Z" />
        </defs>
        <path
          d="M0 106H520M260 28V184"
          stroke="#efece4"
          strokeDasharray="2 4"
          opacity=".5"
        />
        {Array.from({ length: 101 }, (_, i) => (
          <path
            key={i}
            d={`M${10 + i * 5} 39v${i % 10 ? 4 : 10} M${10 + i * 5} 173v-${i % 10 ? 4 : 10}`}
            stroke="#d7c4a3"
            opacity={i % 10 ? 0.33 : 0.8}
          />
        ))}
        {assets.map((asset, i) => (
          <g
            key={asset}
            className="billet"
            style={{
              transform: `translate(${i ? 261 + gap : 71 - gap}px,61px)`,
            }}
          >
            <g transform={i ? "translate(188 0) scale(-1 1)" : undefined}>
              <use href="#face" y="5" fill="#4c473d" stroke="#161714" />
              <use
                href="#face"
                fill={i ? "url(#brass)" : "url(#steel)"}
                stroke="#eee6d5"
                strokeWidth=".8"
              />
              <use href="#face" fill="url(#brush)" />
              <path
                d="M7 11V77M11 11V77M15 11V77M19 11V77M23 11V77"
                stroke="#121210"
                strokeOpacity=".45"
              />
              {Array.from({ length: 15 }, (_, j) => (
                <path
                  key={j}
                  d={`M188 ${9 + j * 5}h-${(j - 2) % 5 ? 7 : 14}`}
                  stroke="#191917"
                  strokeWidth="1.1"
                />
              ))}
            </g>
            <text
              x={i ? 90 : 98}
              y="55"
              textAnchor="middle"
              fontSize="32"
              letterSpacing="-1.8"
              fontWeight="600"
              fill="#272722"
            >
              {asset}
            </text>
          </g>
        ))}
        <path
          d="M260 39V173"
          stroke="var(--alloy)"
          strokeWidth="2"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - percent}
        />
        {!compact && (
          <g
            textAnchor="middle"
            className="mono"
            fill="var(--alloy)"
            fontSize="14"
          >
            <text x="260" y="22">
              {percent}% at reference
            </text>
            <text x="260" y="199">
              {100 - percent}% at venue
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
