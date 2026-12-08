// Made-up sensor history for testing the analytics: weeks of readings every
// 10 minutes, with days and nights, weather, a human who waters the plant
// when it gets dry (and sometimes forgets), and soil that dries faster when
// it's warm, bright and dry out.
//
// Rows are saved with simulated=1, so they never mix with real readings:
// the plants don't talk about them, and `npm run simulate -- --clear` (or the
// button on the analytics tab) removes them.

import { db } from "../db/index.js";

const STEP_MS = 10 * 60_000;

// Each pot gets one of these, so their charts look different.
const PLACES = [
  { place: "sunny windowsill", peakLux: 950, baseTemp: 23.5, dryPerHour: 17 },
  { place: "shady bookshelf", peakLux: 240, baseTemp: 21, dryPerHour: 9 },
  { place: "bright desk", peakLux: 520, baseTemp: 22, dryPerHour: 13 },
];

// Random numbers that come out the same every time for the same pot.
function rng(seedText: string) {
  let s = 2166136261;
  for (const ch of seedText) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822507);
    s = Math.imul(s ^ (s >>> 13), 3266489909);
    return ((s ^= s >>> 16) >>> 0) / 4294967296;
  };
}

export function simulatePot(potId: string, placeIndex: number, days = 21) {
  const where = PLACES[placeIndex % PLACES.length]!;
  const rand = rng(potId);
  const between = (a: number, b: number) => a + (b - a) * rand();
  const noise = (sd: number) => (rand() + rand() + rand() - 1.5) * sd * 2; // roughly bell-shaped

  const end = Math.floor(Date.now() / STEP_MS) * STEP_MS;
  const start = end - days * 24 * 3600_000;

  let moisture = between(1300, 1700); // the soil's true wetness
  let settle = 0; // extra water still draining after a watering
  let soilTemp = where.baseTemp - 1;
  let wantWaterBelow = between(330, 520); // when the human notices it's dry
  let day = -1, cloud = 1, warmer = 0, humid = 0, lampTonight = false;

  const rows: unknown[][] = [];
  for (let ts = start; ts <= end; ts += STEP_MS) {
    const d = new Date(ts);
    const hour = d.getHours() + d.getMinutes() / 60;
    const dayNo = Math.floor((ts - start) / 86_400_000);
    if (dayNo !== day) { // new day, new weather
      day = dayNo;
      cloud = between(0.25, 1);
      warmer = Math.max(-4, Math.min(4, warmer + noise(1.2)));
      humid = Math.max(-15, Math.min(15, humid + noise(5)));
      lampTonight = rand() < 0.6;
    }

    // air: warmest mid-afternoon
    const temp = where.baseTemp + warmer + 3.5 * Math.sin((2 * Math.PI * (hour - 9)) / 24) + noise(0.3);
    const humidity = Math.max(20, Math.min(90, 52 + humid - 2 * (temp - where.baseTemp) + noise(1.5)));

    // light: daylight from 6:30 to 19:30, plus a lamp some evenings
    const sun = hour > 6.5 && hour < 19.5 ? Math.sin((Math.PI * (hour - 6.5)) / 13) : 0;
    let lux = where.peakLux * cloud * sun ** 1.3;
    if (lampTonight && hour >= 19.5 && hour < 23) lux += 85;
    lux = Math.max(0, lux + noise(lux * 0.04 + 0.5));

    // soil temperature follows the air slowly
    soilTemp += (temp - 1 - soilTemp) * 0.05;

    // drying: faster when warm, bright, dry air, and wetter soil
    const rate =
      where.dryPerHour *
      (1 + 0.05 * (temp - 22)) *
      (1 + (0.6 * lux) / 1000) *
      (1 - 0.006 * (humidity - 50)) *
      (0.75 + 0.25 * (moisture / 1200));
    const nearlyBoneDry = Math.min(1, Math.max(0, (moisture - 220) / 120)); // slows near the bottom
    moisture -= (Math.max(0, rate) * nearlyBoneDry) / 6;
    const drained = settle * 0.25; // the first couple of hours, excess water drains out
    settle -= drained;
    moisture -= drained;

    // the human waters it once it's dry and they're awake (sometimes late)
    const awake = hour >= 8 && hour < 22;
    if (awake && moisture < wantWaterBelow && rand() < 0.07) {
      moisture = between(1650, 1900);
      settle = between(80, 160);
      wantWaterBelow = rand() < 0.2 ? 280 : between(330, 520); // 1 in 5: forgets for a while
    }

    rows.push([potId, ts, round(temp, 1), round(humidity, 1), Math.round(lux), Math.round(moisture + noise(12)), round(soilTemp, 1)]);
  }

  const insert = db.prepare(
    `INSERT INTO readings (pot_id, ts, temp, humidity, lux, moisture, soil_temp, simulated)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  db.transaction(() => {
    clearSimulated(potId);
    for (const r of rows) insert.run(...r);
  })();
  return { potId, rows: rows.length, days, place: where.place };
}

export function clearSimulated(potId?: string) {
  const res = potId
    ? db.prepare(`DELETE FROM readings WHERE simulated=1 AND pot_id=?`).run(potId)
    : db.prepare(`DELETE FROM readings WHERE simulated=1`).run();
  return res.changes;
}

const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places;
