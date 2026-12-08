"use client";

// UI kit: every pixel component with fake data and sliders, so you can see
// and tweak them without any pots connected. Hidden: reached from the "?"
// block on the Personalize page (or open /kit directly).
import Link from "next/link";
import { useState } from "react";
import { FACES } from "../_components/pixel/faces";
import PotPortrait from "../_components/pixel/PotPortrait";
import Sprite from "../_components/pixel/Sprite";
import { PRESET_ICONS } from "../_components/pixel/sprites";
import { Lamp, Meter, Panel, PixelButton, Typewriter } from "../_components/pixel/ui";
import HeatStrip from "../_components/stats/HeatStrip";
import Hydration from "../_components/stats/Hydration";
import RainCloud from "../_components/stats/RainCloud";
import SkyWindow from "../_components/stats/SkyWindow";
import SoilWorm from "../_components/stats/SoilWorm";
import { MOOD_COLOR } from "../_lib/mood";

const LINES = [
  "Mwahaha! Phase one of my leafy conquest proceeds flawlessly, fleshy one.",
  "Oh hi there, sunshine! You just made my whole day brighter!",
  "Water... I need... water. Is that too much to ask?",
];

function Slider({ label, value, set, min, max, step = 1 }: { label: string; value: number; set: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <label className="flex items-center gap-3 font-readout text-xl text-mist">
      <span className="w-28">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="flex-1 accent-[var(--color-gold)]" />
      <span className="w-14 text-right text-snow">{value}</span>
    </label>
  );
}

export default function Kit() {
  const [moisture, setMoisture] = useState(900);
  const [lux, setLux] = useState(300);
  const [temp, setTemp] = useState(23);
  const [humidity, setHumidity] = useState(45);
  const [soil, setSoil] = useState(20);
  const [mood, setMood] = useState("happy");
  const [line, setLine] = useState(0);
  const [xp, setXp] = useState(0.6);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-10 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <h1 className="font-pixel text-lg text-lime sm:text-2xl" style={{ textShadow: "3px 3px 0 var(--color-teal)" }}>
          UI KIT
        </h1>
        <Link href="/personalize" className="font-pixel text-[9px] text-gold hover:text-snow">
          ◀ BACK
        </Link>
      </header>

      <Panel title="Sensor widgets" accent="var(--color-sky)" className="space-y-6">
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <Slider label="moisture" value={moisture} set={setMoisture} min={200} max={2000} step={10} />
          <Slider label="light lux" value={lux} set={setLux} min={0} max={3000} step={1} />
          <Slider label="air °C" value={temp} set={setTemp} min={0} max={40} step={0.5} />
          <Slider label="humidity %" value={humidity} set={setHumidity} min={0} max={100} />
          <Slider label="soil °C" value={soil} set={setSoil} min={0} max={35} step={0.5} />
        </div>
        <div className="grid gap-x-4 gap-y-7 sm:grid-cols-2">
          <Panel title="Hydration" accent="var(--color-sky)"><Hydration moisture={moisture} /></Panel>
          <Panel title="Light" accent="var(--color-gold)"><SkyWindow lux={lux} /></Panel>
          <Panel title="Air temp" accent="var(--color-ember)"><HeatStrip temp={temp} /></Panel>
          <Panel title="Humidity" accent="var(--color-ice)"><RainCloud humidity={humidity} /></Panel>
          <Panel title="Soil temp" accent="var(--color-clay)" className="sm:col-span-2"><SoilWorm soilTemp={soil} /></Panel>
        </div>
      </Panel>

      <Panel title="Plant moods" accent="var(--color-lime)" className="space-y-6">
        <div className="flex flex-wrap items-end gap-8">
          <div className="flex h-[170px] items-end">
            <PotPortrait mood={mood} scale={6} />
          </div>
          <div className="font-readout text-3xl" style={{ color: MOOD_COLOR[mood] }}>
            {mood.toUpperCase()}
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {Object.keys(FACES).map((m) => (
            <button
              key={m}
              onClick={() => setMood(m)}
              className="px-box flex flex-col items-center gap-1 p-2"
              style={{ "--fill": m === mood ? "var(--color-navy)" : "var(--color-void)", "--edge": m === mood ? "var(--color-gold)" : "var(--color-shade)" } as React.CSSProperties}
            >
              <Sprite map={FACES[m]!} scale={3} />
              <span className="font-pixel text-[7px] text-mist">{m}</span>
            </button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-x-6 gap-y-8 lg:grid-cols-2">
        <Panel title="Dialog" accent="var(--color-ember)" className="space-y-4">
          <div className="px-box min-h-24 p-3" style={{ "--fill": "var(--color-void)", "--edge": "var(--color-snow)" } as React.CSSProperties}>
            <span className="font-pixel text-[8px] text-gold">REX</span>
            <p className="font-readout text-2xl leading-snug">
              <Typewriter key={line} text={LINES[line]!} />
            </p>
          </div>
          <PixelButton color="var(--color-ember)" onClick={() => setLine((line + 1) % LINES.length)}>
            Next line
          </PixelButton>
        </Panel>

        <Panel title="Controls" accent="var(--color-gold)" className="space-y-5">
          <div className="flex flex-wrap gap-3">
            <PixelButton>Save</PixelButton>
            <PixelButton color="var(--color-ruby)">Stop</PixelButton>
            <PixelButton color="var(--color-cobalt)">Start</PixelButton>
            <PixelButton disabled>Locked</PixelButton>
          </div>
          <input className="px-box px-input" placeholder="> type to your plant" />
          <div className="space-y-2">
            <Slider label="meter" value={xp} set={setXp} min={0} max={1} step={0.05} />
            <Meter value={xp} color="var(--color-gold)" segments={24} height={8} />
            <Meter value={xp} color="var(--color-lime)" segments={10} height={14} />
          </div>
          <div className="flex items-center gap-6 font-readout text-xl text-mist">
            <span className="flex items-center gap-2"><Lamp on /> online</span>
            <span className="flex items-center gap-2"><Lamp on={false} /> offline</span>
          </div>
        </Panel>
      </div>

      <Panel title="Class icons" accent="var(--color-ember)">
        <div className="flex flex-wrap items-end gap-6">
          {Object.entries(PRESET_ICONS).map(([id, map]) => (
            <div key={id} className="flex flex-col items-center gap-2">
              <Sprite map={map} scale={4} />
              <span className="font-pixel text-[7px] text-mist">{id}</span>
            </div>
          ))}
        </div>
      </Panel>
    </main>
  );
}
