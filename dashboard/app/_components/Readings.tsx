"use client";

// The pot's sensors, each as a little game widget.
import type { Pot } from "../_lib/api";
import { Panel } from "./pixel/ui";
import HeatStrip from "./stats/HeatStrip";
import Hydration from "./stats/Hydration";
import RainCloud from "./stats/RainCloud";
import SkyWindow from "./stats/SkyWindow";
import SoilWorm from "./stats/SoilWorm";

export default function Readings({ pot }: { pot: Pot }) {
  const r = pot.latest;
  if (!r) {
    return (
      <Panel title="Sensors">
        <p className="font-readout text-2xl text-mist">Waiting for the first reading…</p>
      </Panel>
    );
  }
  return (
    <div className="grid gap-x-4 gap-y-7 sm:grid-cols-2">
      <Panel title="Hydration" accent="var(--color-sky)">
        <Hydration moisture={r.moisture} />
      </Panel>
      <Panel title="Light" accent="var(--color-gold)">
        <SkyWindow lux={r.lux} />
      </Panel>
      <Panel title="Air temp" accent="var(--color-ember)">
        <HeatStrip temp={r.temp} />
      </Panel>
      <Panel title="Humidity" accent="var(--color-ice)">
        <RainCloud humidity={r.humidity} />
      </Panel>
      <Panel title="Soil temp" accent="var(--color-clay)" className="sm:col-span-2">
        <SoilWorm soilTemp={r.soil_temp} />
      </Panel>
    </div>
  );
}
