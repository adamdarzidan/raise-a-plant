"use client";

// Character sheet for one plant: portrait, name, level, mood and memory.
import type { Pot } from "../_lib/api";
import { MOOD_COLOR, MOOD_LABEL, potMood } from "../_lib/mood";
import PotPortrait from "./pixel/PotPortrait";
import { Lamp, Meter, Panel } from "./pixel/ui";

export default function PlantCard({
  pot,
  now,
  memoryLimitBytes,
  presetLabel,
}: {
  pot: Pot;
  now: number;
  memoryLimitBytes: number;
  presetLabel: string;
}) {
  const mood = potMood(pot, now);
  const level = now ? Math.floor((now - pot.firstSeen) / 86_400_000) + 1 : 1; // days alive
  const talkedRecently = !!now && !!pot.lastEmotion && now - pot.lastEmotion.ts < 60_000;
  return (
    <Panel title="Player" accent="var(--color-lime)" className="flex flex-col items-center gap-4">
      <div className="mt-2 flex h-[170px] items-end justify-center">
        <PotPortrait mood={mood} scale={6} talking={talkedRecently} />
      </div>

      <div className="w-full space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-pixel text-sm text-snow">{pot.name?.trim() || pot.id}</h3>
          <span className="font-pixel text-[9px] text-gold">LV {level}</span>
        </div>

        <div className="flex items-center justify-between font-readout text-xl">
          <span className="flex items-center gap-2 text-mist">
            <Lamp on={pot.online} /> {pot.online ? "ONLINE" : "OFFLINE"}
          </span>
          <span className="text-mist">{presetLabel.toUpperCase()}</span>
        </div>

        <div className="px-box flex items-center justify-between px-3 py-1" style={{ "--fill": "var(--color-void)", "--edge": MOOD_COLOR[mood] } as React.CSSProperties}>
          <span className="px-label">Mood</span>
          <span className="font-readout text-2xl" style={{ color: MOOD_COLOR[mood] }}>
            {(MOOD_LABEL[mood] ?? mood).toUpperCase()}
          </span>
        </div>

        <div>
          <div className="mb-1 flex justify-between">
            <span className="px-label">Memory</span>
            <span className="font-readout text-lg text-mist">
              {(pot.memoryBytes / 1024).toFixed(1)}/{memoryLimitBytes / 1024} KB
            </span>
          </div>
          <Meter value={pot.memoryBytes / memoryLimitBytes} color="var(--color-gold)" segments={20} height={8} />
        </div>

        <p className="text-center font-readout text-lg text-slate">
          {pot.id}
          {pot.latest && ` · read ${new Date(pot.latest.ts).toLocaleTimeString()}`}
        </p>
      </div>
    </Panel>
  );
}
