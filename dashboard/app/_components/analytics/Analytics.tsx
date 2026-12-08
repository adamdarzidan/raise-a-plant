"use client";

// The analytics tab for one pot: when to water it (from the linear-regression
// models trained on the server, see server/src/analytics), moisture history
// and forecast, and day-by-day summaries.

import { useEffect, useState } from "react";
import { api, potLabel, type Analytics as Data, type Pot } from "../../_lib/api";
import { Panel, PixelButton } from "../pixel/ui";
import DailyBars from "./DailyBars";
import ModelCard from "./ModelCard";
import MoistureChart from "./MoistureChart";
import WaterCountdown from "./WaterCountdown";

export default function Analytics({ pot, now }: { pot: Pot; now: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const get = () =>
      api.analytics(pot.id).then(
        (d) => !cancelled && (setData(d), setError(null)),
        (e) => !cancelled && setError(String(e)),
      );
    get();
    const id = setInterval(get, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pot.id]);

  async function run(label: string, fn: () => Promise<{ analytics: Data } | Data>) {
    setBusy(label);
    try {
      const r = await fn();
      setData("analytics" in r ? r.analytics : r);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  const a = data?.potId === pot.id ? data : null;
  const days = a?.daily ?? [];

  return (
    <div className="space-y-8">
      <Panel title={`Watering forecast · ${potLabel(pot)}`} accent="var(--color-sky)">
        {a ? <WaterCountdown a={a} now={now} /> : <p className="font-readout text-2xl text-mist">Crunching numbers…</p>}
        {error && <p className="mt-3 font-readout text-lg text-ember">{error}</p>}
      </Panel>

      <Panel title="Moisture · last 2 weeks + forecast" accent="var(--color-ice)">
        {a ? <MoistureChart a={a} now={now} /> : null}
      </Panel>

      <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid gap-y-8">
          <Panel title="Light per day" accent="var(--color-gold)">
            <DailyBars
              bars={days.map((d) => ({ day: d.day, to: d.lightHours }))}
              color="var(--color-gold)"
              max={Math.max(12, ...days.map((d) => d.lightHours))}
              unit="hours of light"
              describe={(b) => `${b.to} hours of light`}
            />
          </Panel>
          <Panel title="Temp range per day" accent="var(--color-ember)">
            <DailyBars
              bars={days.map((d) => ({ day: d.day, from: d.tempMin ?? 0, to: d.tempMax ?? 0, mark: d.tempAvg }))}
              color="var(--color-ember)"
              min={Math.floor(Math.min(15, ...days.map((d) => d.tempMin ?? 99)) / 5) * 5}
              max={Math.ceil(Math.max(30, ...days.map((d) => d.tempMax ?? 0)) / 5) * 5}
              unit="°C"
              describe={(b) => `${b.from}–${b.to} °C, average ${b.mark ?? "—"} °C (white tick)`}
            />
          </Panel>
          <Panel title="Thirsty hours per day" accent="var(--color-ruby)">
            <DailyBars
              bars={days.map((d) => ({ day: d.day, to: d.thirstyHours }))}
              color="var(--color-ruby)"
              max={Math.max(6, ...days.map((d) => d.thirstyHours))}
              unit="thirsty hours"
              describe={(b) => {
                const d = days.find((x) => x.day === b.day);
                return `${b.to} h below the thirsty line · happy ${d?.happyPct ?? 0}% of the day`;
              }}
            />
          </Panel>
        </div>

        <Panel title="The models" accent="var(--color-lime)">
          {a ? <ModelCard a={a} now={now} /> : null}
        </Panel>
      </div>

      <Panel title="Test data" accent="var(--color-slate)">
        <p className="mb-4 font-readout text-xl text-mist">
          Make up three weeks of readings for this pot (days, nights, weather, waterings) to try the models. It&apos;s kept
          apart from real readings: the plant never talks about it.
        </p>
        <div className="flex flex-wrap gap-3">
          <PixelButton disabled={!!busy} onClick={() => run("sim", () => api.simulate(pot.id, 21))}>
            {busy === "sim" ? "GENERATING…" : "GENERATE TEST DATA"}
          </PixelButton>
          <PixelButton
            color="var(--color-ruby)"
            disabled={!!busy || a?.source !== "simulated"}
            onClick={() => run("clear", () => api.clearSimulated(pot.id))}
          >
            {busy === "clear" ? "CLEARING…" : "CLEAR TEST DATA"}
          </PixelButton>
          <PixelButton color="var(--color-cobalt)" disabled={!!busy} onClick={() => run("train", () => api.analytics(pot.id, true))}>
            {busy === "train" ? "TRAINING…" : "RETRAIN NOW"}
          </PixelButton>
        </div>
        {a && (
          <p className="mt-3 font-readout text-lg text-slate">
            {a.readings.toLocaleString()} ten-minute readings in use ({a.source === "simulated" ? "test data" : "real"})
          </p>
        )}
      </Panel>
    </div>
  );
}
