// Plants speak up on their own when a sensor changes a lot: watered, light
// switched on or off, a big temperature swing...
//
// For each pot and sensor we keep a baseline (the value when it last
// commented, or when the server started). When a reading moves far enough
// from it, for two readings in a row (so a single glitchy reading doesn't
// count), the plant comments and the baseline moves to the new value.
// Thresholds are deliberately big: this is for real events, not drift.

import { plantRemark, SENSORS } from "../ai/index.js";
import { getMemory, remember } from "../db/memory.js";
import { getPot, isOnline, listPots, potName } from "../db/pots.js";
import { getLatestReading, getStats } from "../db/readings.js";
import { chatterSettings, floorIsFree, sayOnPot } from "../chatter/index.js";
import { potEvents } from "../events.js";
import type { Reading } from "../types.js";

type Sensor = {
  key: "moisture" | "temp" | "humidity" | "lux" | "soilTemp";
  label: string;
  unit: string;
  bigChange: (from: number, to: number) => boolean;
};

// What counts as a big change
export const SENSOR_THRESHOLDS: Sensor[] = [
  { key: "moisture", label: "soil moisture", unit: "", bigChange: (a, b) => Math.abs(b - a) >= 300 },
  { key: "temp", label: "air temperature", unit: "°C", bigChange: (a, b) => Math.abs(b - a) >= 5 },
  { key: "humidity", label: "air humidity", unit: "%", bigChange: (a, b) => Math.abs(b - a) >= 20 },
  {
    key: "lux",
    label: "light level",
    unit: " lux",
    // light varies hugely, so it needs both a big jump and a big ratio
    bigChange: (a, b) => Math.abs(b - a) >= 150 && (Math.max(a, b) + 1) / (Math.min(a, b) + 1) >= 8,
  },
  { key: "soilTemp", label: "soil temperature", unit: "°C", bigChange: (a, b) => Math.abs(b - a) >= 4 },
];

const CONFIRM_READINGS = 2; // the change must show in this many readings in a row
const COOLDOWN_MS = 10 * 60_000; // at most one remark per pot per 10 minutes
const QUIET_MS = 60_000; // and not within a minute of a human talking

type State = {
  baseline: Partial<Record<Sensor["key"], { value: number; ts: number }>>;
  streak: Partial<Record<Sensor["key"], number>>;
  lastRemark: number;
  speaking: boolean;
};
const pots = new Map<string, State>();

function onReading(potId: string, reading: Reading) {
  let st = pots.get(potId);
  if (!st) pots.set(potId, (st = { baseline: {}, streak: {}, lastRemark: 0, speaking: false }));
  const now = Date.now();

  const changes: string[] = [];
  const changed: Sensor["key"][] = [];
  for (const s of SENSOR_THRESHOLDS) {
    const v = reading[s.key];
    if (typeof v !== "number") continue;
    const base = st.baseline[s.key];
    if (!base) {
      st.baseline[s.key] = { value: v, ts: now };
      continue;
    }
    if (!s.bigChange(base.value, v)) {
      st.streak[s.key] = 0;
      continue;
    }
    st.streak[s.key] = (st.streak[s.key] ?? 0) + 1;
    if (st.streak[s.key]! >= CONFIRM_READINGS) {
      const mins = Math.max(1, Math.round((now - base.ts) / 60_000));
      const fmt = (n: number) => `${Math.round(n * 10) / 10}${s.unit}`;
      changes.push(`your ${s.label} went from ${fmt(base.value)} to ${fmt(v)} over the last ${mins} minute${mins === 1 ? "" : "s"}`);
      changed.push(s.key);
    }
  }
  if (changes.length === 0) return;

  // turned off: accept the new values quietly
  const moveBaselines = () => {
    for (const k of changed) {
      st.baseline[k] = { value: reading[k] as number, ts: now };
      st.streak[k] = 0;
    }
  };
  if (!chatterSettings().remarks) return moveBaselines();

  // Someone's talking, or it spoke recently: keep the change pending and
  // say it once the coast is clear (if it's still true then).
  const pot = getPot(potId);
  if (!pot || !isOnline(pot) || st.speaking || now - st.lastRemark < COOLDOWN_MS || !floorIsFree(QUIET_MS)) return;

  moveBaselines();
  st.lastRemark = now;
  st.speaking = true;
  const change = changes.join("; and ");
  speakUp(potId, change).finally(() => (st.speaking = false));
}

async function speakUp(potId: string, change: string) {
  const pot = getPot(potId)!;
  console.log(`reactions: ${potId} noticed: ${change}`);
  try {
    const names = Object.fromEntries(listPots().map((p) => [p.id, potName(p)]));
    const reply = await plantRemark(
      change,
      { name: pot.name, potId, reading: getLatestReading(potId), stats: getStats(potId) },
      { preset: pot.preset, custom: pot.custom_personality },
      getMemory(potId),
      names,
    );
    // someone may have started talking while Claude was thinking
    if (!floorIsFree(QUIET_MS)) return;
    remember(potId, change, reply.say, reply.emotion, SENSORS);
    console.log(`reactions: ${potId} says "${reply.say}" [${reply.emotion}]`);
    await sayOnPot(potId, reply, reply.keepTalking);
  } catch (err) {
    console.error("reactions: failed:", err);
  }
}

// starts listening for new sensor readings, doesn't read the sensor itself --> connects incoming readings to the reaction logic 
export function initReactions() {
  potEvents.on("reading", ({ potId, reading }: { potId: string; reading: Reading }) => onReading(potId, reading));
}
