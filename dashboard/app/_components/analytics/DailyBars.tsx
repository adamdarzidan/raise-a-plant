"use client";

// A small bar chart with one bar per day. Bars can float (from..to), e.g. a
// day's lowest to highest temperature. Hover a bar to read it.

import { useState } from "react";
import { parseDay } from "./format";
import { useWidth } from "./useWidth";

export type DayBar = { day: string; from?: number; to: number; mark?: number | null };

const H = 120;
const PAD = { top: 10, right: 6, bottom: 22, left: 34 };

export default function DailyBars({
  bars,
  color,
  max,
  min = 0,
  unit,
  describe,
}: {
  bars: DayBar[];
  color: string;
  max: number;
  min?: number;
  unit: string;
  describe: (b: DayBar) => string; // tooltip text
}) {
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const [hover, setHover] = useState<number | null>(null);
  if (!bars.length) return <p className="font-readout text-lg text-mist">No days yet.</p>;

  const w = Math.max(200, width);
  const slot = (w - PAD.left - PAD.right) / bars.length;
  const barW = Math.max(3, Math.min(18, slot - 2)); // 2px gap between bars
  const y = (v: number) => PAD.top + (1 - (Math.min(max, Math.max(min, v)) - min) / (max - min)) * (H - PAD.top - PAD.bottom);
  const every = Math.ceil(bars.length / Math.max(2, Math.floor(w / 46)));
  const shown = hover !== null ? bars[hover] : null;

  return (
    <div ref={ref}>
      <svg width={w} height={H} className="block select-none" onPointerLeave={() => setHover(null)} role="img" aria-label={`${unit} per day`}>
        {[min, (min + max) / 2, max].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-shade)" />
            <text x={PAD.left - 5} y={y(v) + 4} textAnchor="end" fill="var(--color-mist)" className="font-readout" fontSize={14}>
              {Math.round(v)}
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const top = y(b.to);
          const bottom = y(b.from ?? min);
          return (
            <g key={b.day} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              {/* wide invisible hit area */}
              <rect x={cx - slot / 2} y={PAD.top} width={slot} height={H - PAD.top - PAD.bottom} fill="transparent" />
              <rect
                x={cx - barW / 2}
                y={top}
                width={barW}
                height={Math.max(2, bottom - top)}
                fill={color}
                opacity={hover === null || hover === i ? 1 : 0.45}
              />
              {b.mark != null && <rect x={cx - barW / 2 - 1} y={y(b.mark) - 1} width={barW + 2} height={2} fill="var(--color-snow)" />}
              {i % every === 0 && (
                <text x={cx} y={H - 6} textAnchor="middle" fill="var(--color-mist)" className="font-readout" fontSize={14}>
                  {parseDay(b.day).getDate()}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="h-6 font-readout text-lg text-snow">
        {shown ? (
          <>
            <span className="text-mist">
              {parseDay(shown.day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}:
            </span>{" "}
            {describe(shown)}
          </>
        ) : (
          <span className="text-slate">hover a bar</span>
        )}
      </p>
    </div>
  );
}
