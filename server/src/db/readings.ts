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

export function getLatestReading(potId: string) {
  return db
    .prepare(`SELECT * FROM readings WHERE pot_id=? ORDER BY ts DESC LIMIT 1 `)
    .get(potId);
}

export function getReadings(potId: string, since: number) {
  return db
    .prepare(`SELECT * FROM readings WHERE pot_id=? AND ts>=? ORDER BY ts`)
    .all(potId, since);
}
