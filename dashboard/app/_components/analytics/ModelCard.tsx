"use client";

// The trained models, shown like a character's stat sheet.

import type { Analytics } from "../../_lib/api";
import { Meter } from "../pixel/ui";
import { ago } from "./format";

const LABEL: Record<string, string> = { temp: "Warmer", humidity: "More humid", lux: "Brighter", moisture: "Wetter soil" };

export default function ModelCard({ a, now }: { a: Analytics; now: number }) {
  const m = a.model;
  const biggest = Math.max(0.01, ...(m?.effects.map((e) => Math.abs(e.perHour)) ?? []));

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="font-pixel text-[9px] text-gold">1 · TREND LINE</h3>
        {a.trend ? (
          <>
            <p className="font-readout text-xl text-snow">
              moisture = {Math.round(a.trend.line[0]!.moisture)} {a.trend.perHour < 0 ? "−" : "+"} {Math.abs(a.trend.perHour)} × hours
            </p>
            <Fit label="R² (fit)" value={a.trend.r2} />
            <p className="font-readout text-lg text-mist">{a.trend.points} readings since the last watering</p>
          </>
        ) : (
          <p className="font-readout text-lg text-mist">Waiting for a few hours of readings.</p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-pixel text-[9px] text-gold">2 · DRYING-SPEED MODEL</h3>
        {m ? (
          <>
            <p className="font-readout text-lg break-words text-snow">{m.equation}</p>
            <Fit label="R² (test)" value={m.test.r2} />
            <p className="font-readout text-lg text-mist">
              trained on {m.trainSamples} samples, tested on {m.test.samples} newer ones · off by ±{m.test.mae} per hour on
              average (normal speed {m.avgRatePerHour}/h)
            </p>
            <div className="space-y-1 pt-1">
              <p className="font-pixel text-[7px] text-mist">WHAT DRIES IT FASTER (PER HOUR)</p>
              {m.effects.map((e) => (
                <div key={e.feature} className="grid grid-cols-[150px_1fr_56px] items-center gap-3 font-readout text-lg">
                  <span className="text-snow">
                    {LABEL[e.feature] ?? e.feature} <span className="text-mist">{e.change}</span>
                  </span>
                  <Meter
                    value={Math.abs(e.perHour) / biggest}
                    segments={10}
                    height={8}
                    color={e.perHour >= 0 ? "var(--color-ember)" : "var(--color-ice)"}
                  />
                  <span className="text-right text-snow">
                    {e.perHour >= 0 ? "+" : "−"}
                    {Math.abs(e.perHour)}
                  </span>
                </div>
              ))}
              <p className="font-readout text-base text-slate">orange = dries faster · blue = slower</p>
            </div>
          </>
        ) : (
          <p className="font-readout text-lg text-mist">Needs about two days of readings to learn from.</p>
        )}
      </section>

      <p className="font-readout text-base text-slate">
        Trained on the server {now ? ago(a.trainedAt, now) : ""} in {a.trainMs} ms · retrains every 10 min ·{" "}
        {a.source === "simulated" ? "using TEST DATA" : "using real readings"}
      </p>
    </div>
  );
}

function Fit({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid grid-cols-[96px_1fr_48px] items-center gap-3 font-readout text-lg">
      <span className="text-mist">{label}</span>
      <Meter value={value} segments={20} height={8} color={value >= 0.6 ? "var(--color-lime)" : value >= 0.3 ? "var(--color-gold)" : "var(--color-ember)"} />
      <span className="text-right text-snow">{value.toFixed(2)}</span>
    </div>
  );
}
