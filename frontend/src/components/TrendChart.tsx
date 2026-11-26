import React from "react";

interface SeriesPoint {
  day: number;
  value: number;
}

interface TrendChartProps {
  title: string;
  unit: string;
  points: SeriesPoint[];
  accentColor?: string;
}

export const TrendChart: React.FC<TrendChartProps> = ({
  title,
  unit,
  points,
  accentColor = "#38bdf8",
}) => {
  if (points.length === 0) return null;
  const w = 360;
  const h = 135;
  const pad = { l: 44, r: 16, t: 18, b: 26 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;

  const vals = points.map((p) => p.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = rawMax - rawMin || 1;
  const minV = rawMin - span * 0.1;
  const maxV = rawMax + span * 0.1;

  const toX = (idx: number) =>
    points.length === 1 ? pad.l + innerW / 2 : pad.l + (idx / (points.length - 1)) * innerW;
  const toY = (v: number) => pad.t + innerH - ((v - minV) / (maxV - minV || 1)) * innerH;

  const poly = points.map((p, i) => `${toX(i).toFixed(1)},${toY(p.value).toFixed(1)}`).join(" ");

  return (
    <div className="chart-card">
      <div className="chart-head">
        <span>{title}</span>
        <span className="muted">{unit}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg" role="img" aria-label={title}>
        <line x1={pad.l} y1={pad.t} x2={pad.l} y2={pad.t + innerH} stroke="#334155" strokeWidth="1" />
        <line
          x1={pad.l}
          y1={pad.t + innerH}
          x2={pad.l + innerW}
          y2={pad.t + innerH}
          stroke="#334155"
          strokeWidth="1"
        />
        <text x={pad.l - 6} y={pad.t + 8} textAnchor="end" fontSize="10" fill="#94a3b8">
          {maxV.toFixed(1)}
        </text>
        <text x={pad.l - 6} y={pad.t + innerH} textAnchor="end" fontSize="10" fill="#94a3b8">
          {minV.toFixed(1)}
        </text>
        {points.length > 1 && (
          <polyline fill="none" stroke={accentColor} strokeWidth="2.2" points={poly} />
        )}
        {points.map((p, i) => (
          <g key={p.day}>
            <circle cx={toX(i)} cy={toY(p.value)} r="3.2" fill={accentColor} />
            {(points.length <= 8 || i === 0 || i === points.length - 1 || p.day % 2 === 0) && (
              <text
                x={toX(i)}
                y={pad.t + innerH + 15}
                textAnchor="middle"
                fontSize="10"
                fill="#94a3b8"
              >
                D{p.day}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
};
