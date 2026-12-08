"use client";

// Soil moisture over time, plus where it's heading:
//   solid blue   = what the sensor measured (hourly average)
//   dotted white = trend line since the last watering (model 1)
//   dashed gold  = the drying-speed model's forecast (model 2)
//   red line     = thirsty
//   ▲ markers    = waterings
// Hover (or drag a finger) to read any hour.

import { useState } from "react";
import type { Analytics } from "../../_lib/api";
import { dateTime, dayLabel } from "./format";
import { useWidth } from "./useWidth";

const H = 260;
const PAD = { top: 16, right: 16, bottom: 30, left: 44 };
const Y_MAX = 2000; // the soil sensor's range
const DAY = 24 * 3600_000;

const C = {
  measured: "var(--color-sky)",
  trend: "var(--color-snow)",
  forecast: "var(--color-gold)",
  thirsty: "var(--color-ruby)",
  watered: "var(--color-ice)",
  grid: "var(--color-shade)",
  text: "var(--color-mist)",
};

export default function MoistureChart({ a, now }: { a: Analytics; now: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null); // a timestamp

  const series = a.series;
  if (series.length < 2) return <p className="font-readout text-xl text-mist">Not enough readings to draw yet.</p>;

  const t0 = series[0]!.ts;
  const lastForecast = a.forecast[a.forecast.length - 1]?.ts ?? 0;
  const t1 = Math.max(series[series.length - 1]!.ts, lastForecast, a.trend?.line[1]?.ts ?? 0, now || 0);
  const tEnd = Math.min(t1, series[series.length - 1]!.ts + 7 * DAY); // show at most a week ahead

  const w = Math.max(280, width);
  const x = (ts: number) => PAD.left + ((ts - t0) / (tEnd - t0)) * (w - PAD.left - PAD.right);
  const y = (m: number) => PAD.top + (1 - Math.min(Y_MAX, Math.max(0, m)) / Y_MAX) * (H - PAD.top - PAD.bottom);

  // measured line, split where readings are missing
  const segments: string[] = [];
  let cur: string[] = [];
  series.forEach((p, i) => {
    const gap = i > 0 && p.ts - series[i - 1]!.ts > 3 * 3600_000;
    if (p.moisture === null || gap) {
      if (cur.length > 1) segments.push(cur.join(" "));
      cur = [];
    }
    if (p.moisture !== null) cur.push(`${x(p.ts).toFixed(1)},${y(p.moisture).toFixed(1)}`);
  });
  if (cur.length > 1) segments.push(cur.join(" "));

  const clipTs = (ts: number) => Math.min(ts, tEnd);
  const forecastPts = a.forecast.filter((p) => p.ts <= tEnd).map((p) => `${x(p.ts)},${y(p.moisture)}`).join(" ");
  const trend = a.trend;
  const dryAt = a.prediction.dryAt;

  // day ticks at midnight; fewer labels when narrow
  const ticks: number[] = [];
  const first = new Date(t0);
  first.setHours(24, 0, 0, 0);
  for (let t = first.getTime(); t < tEnd; t += DAY) ticks.push(t);
  const every = Math.ceil(ticks.length / Math.max(2, Math.floor((w - PAD.left) / 70)));

  // hover: nearest measured hour, or the forecast in the future
  const hovered = hover === null ? null : nearest(a, hover);
  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    if (px < PAD.left || px > w - PAD.right) return setHover(null);
    setHover(t0 + ((px - PAD.left) / (w - PAD.left - PAD.right)) * (tEnd - t0));
  }

  return (
    <div ref={ref} className="relative">
      <Legend simulated={a.source === "simulated"} hasForecast={a.forecast.length > 1} hasTrend={!!trend} />
      <svg
        width={w}
        height={H}
        className="block touch-none select-none"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Soil moisture over the last ${Math.round((series[series.length - 1]!.ts - t0) / DAY)} days with a forecast`}
      >
        {/* grid + y axis */}
        {[0, 500, 1000, 1500, 2000].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} stroke={C.grid} strokeWidth={1} />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fill={C.text} className="font-readout" fontSize={15}>
              {v}
            </text>
          </g>
        ))}
        {ticks.map((t, i) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} stroke={C.text} />
            {i % every === 0 && (
              <text x={x(t)} y={H - 10} textAnchor="middle" fill={C.text} className="font-readout" fontSize={15}>
                {dayLabel(t)}
              </text>
            )}
          </g>
        ))}

        {/* thirsty line */}
        <line x1={PAD.left} x2={w - PAD.right} y1={y(a.threshold)} y2={y(a.threshold)} stroke={C.thirsty} strokeWidth={2} />
        <text x={PAD.left + 6} y={y(a.threshold) - 6} fill={C.text} className="font-pixel" fontSize={7}>
          THIRSTY ({a.threshold})
        </text>

        {/* now */}
        {now > t0 && now < tEnd && (
          <g>
            <line x1={x(now)} x2={x(now)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-slate)" strokeDasharray="2 4" />
            <text x={x(now) + 4} y={PAD.top + 8} fill={C.text} className="font-pixel" fontSize={7}>
              NOW
            </text>
          </g>
        )}

        {/* measured */}
        {segments.map((pts, i) => (
          <polyline key={i} points={pts} fill="none" stroke={C.measured} strokeWidth={2} strokeLinejoin="round" />
        ))}

        {/* model 1: trend since last watering */}
        {trend && trend.line.length === 2 && (
          <line
            x1={x(trend.line[0]!.ts)}
            y1={y(trend.line[0]!.moisture)}
            x2={x(clipTs(trend.line[1]!.ts))}
            y2={y(
              trend.line[0]!.moisture +
                ((trend.line[1]!.moisture - trend.line[0]!.moisture) * (clipTs(trend.line[1]!.ts) - trend.line[0]!.ts)) /
                  Math.max(1, trend.line[1]!.ts - trend.line[0]!.ts),
            )}
            stroke={C.trend}
            strokeWidth={2}
            strokeDasharray="1 5"
            strokeLinecap="round"
          />
        )}

        {/* model 2: forecast */}
        {a.forecast.length > 1 && (
          <polyline points={forecastPts} fill="none" stroke={C.forecast} strokeWidth={2} strokeDasharray="8 5" />
        )}

        {/* waterings */}
        {a.waterings.filter((t) => t >= t0).map((t) => (
          <path
            key={t}
            d={`M${x(t)},${H - PAD.bottom - 1} l-5,-8 h10 z`}
            fill={C.watered}
            stroke="var(--color-ink)"
            strokeWidth={1}
          >
            <title>Watered {dateTime(t)}</title>
          </path>
        ))}

        {/* predicted "needs water" point */}
        {dryAt !== null && dryAt <= tEnd && dryAt >= t0 && (
          <g>
            <rect x={x(dryAt) - 5} y={y(a.threshold) - 5} width={10} height={10} fill={C.forecast} stroke="var(--color-ink)" strokeWidth={2} />
            <text
              x={x(dryAt)}
              y={y(a.threshold) + 22}
              textAnchor={x(dryAt) > w - 90 ? "end" : "middle"}
              fill="var(--color-snow)"
              className="font-pixel"
              fontSize={7}
            >
              WATER HERE
            </text>
          </g>
        )}

        {/* hover */}
        {hovered && (
          <g pointerEvents="none">
            <line x1={x(hovered.ts)} x2={x(hovered.ts)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-snow)" strokeWidth={1} />
            <circle
              cx={x(hovered.ts)}
              cy={y(hovered.moisture)}
              r={5}
              fill={hovered.kind === "forecast" ? C.forecast : C.measured}
              stroke="var(--color-void)"
              strokeWidth={2}
            />
          </g>
        )}
      </svg>
      {hovered && <Tooltip h={hovered} left={x(hovered.ts)} width={w} />}
    </div>
  );
}

type Hovered = {
  ts: number;
  moisture: number;
  kind: "measured" | "forecast";
  temp?: number | null;
  lux?: number | null;
  humidity?: number | null;
};

function nearest(a: Analytics, ts: number): Hovered | null {
  const last = a.series[a.series.length - 1]!;
  if (ts > last.ts && a.forecast.length > 1) {
    const f = a.forecast.reduce((b, p) => (Math.abs(p.ts - ts) < Math.abs(b.ts - ts) ? p : b));
    return { ts: f.ts, moisture: f.moisture, kind: "forecast" };
  }
  let best = a.series[0]!;
  for (const p of a.series) if (Math.abs(p.ts - ts) < Math.abs(best.ts - ts)) best = p;
  if (best.moisture === null) return null;
  return { ts: best.ts, moisture: best.moisture, kind: "measured", temp: best.temp, lux: best.lux, humidity: best.humidity };
}

function Tooltip({ h, left, width }: { h: Hovered; left: number; width: number }) {
  const flip = left > width - 190;
  return (
    <div
      className="px-box pointer-events-none absolute top-10 z-10 px-3 py-2 font-readout text-lg leading-tight text-snow"
      style={{ left: flip ? undefined : left + 12, right: flip ? width - left + 12 : undefined, "--fill": "var(--color-ink)" } as React.CSSProperties}
    >
      <div className="text-mist">{dateTime(h.ts)}</div>
      <div>
        {h.kind === "forecast" ? "forecast " : "moisture "}
        <b>{Math.round(h.moisture)}</b>
      </div>
      {h.kind === "measured" && (
        <div className="text-mist">
          {h.temp != null && `${h.temp.toFixed(1)}°C`} {h.lux != null && `· ${Math.round(h.lux)} lux`}{" "}
          {h.humidity != null && `· ${Math.round(h.humidity)}%`}
        </div>
      )}
    </div>
  );
}

function Legend({ simulated, hasForecast, hasTrend }: { simulated: boolean; hasForecast: boolean; hasTrend: boolean }) {
  const item = (swatch: React.ReactNode, label: string) => (
    <span className="flex items-center gap-2">
      <svg width={22} height={10} aria-hidden>
        {swatch}
      </svg>
      {label}
    </span>
  );
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-readout text-lg text-mist">
      {item(<line x1={0} x2={22} y1={5} y2={5} stroke={C.measured} strokeWidth={2} />, "measured")}
      {hasTrend && item(<line x1={1} x2={22} y1={5} y2={5} stroke={C.trend} strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" />, "trend line")}
      {hasForecast && item(<line x1={0} x2={22} y1={5} y2={5} stroke={C.forecast} strokeWidth={2} strokeDasharray="8 5" />, "model forecast")}
      {item(<line x1={0} x2={22} y1={5} y2={5} stroke={C.thirsty} strokeWidth={2} />, "thirsty")}
      {item(<path d="M11,9 l-5,-8 h10 z" fill={C.watered} />, "watered")}
      {simulated && (
        <span className="px-box ml-auto px-2 py-1 font-pixel text-[7px] text-ink" style={{ "--fill": "var(--color-gold)" } as React.CSSProperties}>
          TEST DATA
        </span>
      )}
    </div>
  );
}
