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
