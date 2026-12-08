"use client";

// The headline: when does this plant need water?

import type { Analytics } from "../../_lib/api";
import Sprite from "../pixel/Sprite";
import { DROP, drainedDrop } from "../pixel/sprites";
import { Meter } from "../pixel/ui";
import { ago, dateTime, duration } from "./format";

export default function WaterCountdown({ a, now }: { a: Analytics; now: number }) {
  const { dryAt, method } = a.prediction;
  const left = dryAt !== null && now ? (dryAt - now) / 3600_000 : null;
  const overdue = left !== null && left <= 0;
  const soon = left !== null && left > 0 && left < 12;
  const m = a.latestMoisture;
  // how full the "tank" is between thirsty and soaked
  const fill = m === null ? 0 : (m - a.threshold) / (1800 - a.threshold);

  const how =
    method === "model"
      ? `drying-speed model · tested R² ${a.model!.test.r2.toFixed(2)}`
      : method === "trend"
        ? `trend line since last watering · R² ${a.trend!.r2.toFixed(2)}`
        : "";

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className={overdue ? "anim-shake" : soon ? "anim-bob" : ""}>
        <Sprite map={overdue ? drainedDrop(7) : fill < 0.5 ? drainedDrop(4) : DROP} scale={9} title="water level" />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {left === null ? (
          <>
            <p className="font-pixel text-sm text-mist">NO FORECAST YET</p>
            <p className="font-readout text-xl text-mist">
              The model needs about two days of readings (or press GENERATE TEST DATA).
            </p>
          </>
        ) : overdue ? (
          <>
            <p className="anim-blink font-pixel text-base text-ember sm:text-lg">WATER NOW!</p>
            <p className="font-readout text-2xl text-snow">Thirsty for {duration(-left)} (since {dateTime(dryAt!)})</p>
          </>
        ) : (
          <>
            <p className="font-pixel text-[9px] text-mist">NEEDS WATER IN</p>
            <p className={`font-pixel text-xl sm:text-2xl ${soon ? "text-gold" : "text-lime"}`}>{duration(left).toUpperCase()}</p>
            <p className="font-readout text-2xl text-snow">around {dateTime(dryAt!)}</p>
          </>
        )}
        {how && <p className="font-readout text-lg text-mist">{how}</p>}
        <Meter value={fill} segments={20} color={overdue ? "var(--color-ruby)" : soon ? "var(--color-gold)" : "var(--color-sky)"} />
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 font-readout text-xl">
        <Stat label="moisture now" value={m === null ? "—" : String(Math.round(m))} />
        <Stat label="dries per day" value={a.trend ? String(-a.trend.perDay) : "—"} />
        <Stat label="last watered" value={a.lastWatered && now ? ago(a.lastWatered, now) : "—"} />
        <Stat label="waters every" value={a.avgDaysBetweenWaterings ? `${a.avgDaysBetweenWaterings} days` : "—"} />
      </dl>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-pixel text-[7px] text-mist uppercase">{label}</dt>
      <dd className="text-snow">{value}</dd>
    </div>
  );
}
