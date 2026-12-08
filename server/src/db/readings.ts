import { db } from "./index.js";
import type { Reading } from "../types.js";

export function insertReadings(potId: string, data: Reading) {
  const lux = data.lux ?? null;
  const temp = data.temp ?? null;
  const humidity = data.humidity ?? null;
  const moisture = data.moisture ?? null;
  const soilTemp = data.soilTemp ?? null;
  const ts = Date.now(); // ESP32 has no real clock, so the server stamps it

  db.prepare(
    `INSERT INTO readings (pot_id, ts, lux, temp, humidity, moisture, soil_temp)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(potId, ts, lux, temp, humidity, moisture, soilTemp);

  console.log(`db: saved reading from ${potId}`);
}

// Real readings only: made-up test data (simulated=1) is only used by the
// analytics tab, so the plants never talk about fake numbers.
export function getLatestReading(potId: string) {
  return db
    .prepare(`SELECT * FROM readings WHERE pot_id=? AND simulated=0 ORDER BY ts DESC LIMIT 1`)
    .get(potId);
}

export function getReadings(potId: string, since: number) {
  return db
    .prepare(`SELECT * FROM readings WHERE pot_id=? AND ts>=? AND simulated=0 ORDER BY ts`)
    .all(potId, since);
}

const FIELDS = ["temp", "humidity", "lux", "moisture", "soil_temp"] as const;
const round = (v: number) => Math.round(v * 10) / 10;

// A summary of the last `hours` of readings, so the plant knows its own
// history: lowest / highest / average of each sensor, and when it was last
// watered (the moisture reading jumping up).
export function getStats(potId: string, hours = 24) {
  const rows = getReadings(potId, Date.now() - hours * 3600_000) as Record<string, number | null>[];
  if (rows.length === 0) return null;

  const sensors: Record<string, { min: number; max: number; avg: number }> = {};
  for (const f of FIELDS) {
    const vals = rows.map((r) => r[f]).filter((v): v is number => typeof v === "number");
    if (vals.length === 0) continue;
    sensors[f] = {
      min: round(Math.min(...vals)),
      max: round(Math.max(...vals)),
      avg: round(vals.reduce((a, b) => a + b, 0) / vals.length),
    };
  }

  // watering = moisture up by 150+ within a few readings
  let lastWatered: number | null = null;
  const WATER_JUMP = 150;
  for (let i = rows.length - 1; i >= 3 && lastWatered === null; i--) {
    const now = rows[i]!.moisture, before = rows[i - 3]!.moisture;
    if (typeof now === "number" && typeof before === "number" && now - before >= WATER_JUMP) {
      lastWatered = rows[i]!.ts as number;
    }
  }

  const ago = (ts: number) => {
    const min = Math.round((Date.now() - ts) / 60000);
    return min < 60 ? `${min} minutes ago` : `${Math.round(min / 60)} hours ago`;
  };
  return {
    period: `last ${hours} hours (${rows.length} readings)`,
    sensors,
    last_watered: lastWatered ? ago(lastWatered) : `not in the last ${hours} hours`,
  };
}
