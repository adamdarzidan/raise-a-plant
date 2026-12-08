// Watering predictions + history stats for the dashboard's analytics tab.
//
// Two linear-regression models per pot, both trained here on the server:
//
// 1. Trend line: moisture vs. time since the last watering. Simple: where the
//    straight line crosses "thirsty" is when it needs water.
//
// 2. Drying-rate model: how fast the soil dries (moisture lost per hour),
//    learned from the pot's whole history:
//       rate ≈ b0 + b1·temp + b2·humidity + b3·light + b4·moisture
//    (Each sample: the drying speed over a 4-hour window.)
//    It's tested on the most recent 20% of the data after training on the
//    first 80%. To predict, it walks forward hour by hour using this pot's
//    typical day (temperature, humidity and light at each hour, from the last
//    week), so it knows the soil dries faster on a warm afternoon than at night.
//
// The prediction uses model 2 when it tests well, otherwise model 1.
// Models are retrained every 10 minutes and saved in the `models` table.
//
// If a pot has made-up test data (see simulate.ts), its analytics use only
// that; otherwise only its real readings.

import { db } from "../db/index.js";
import { listPots } from "../db/pots.js";
import { fitLinear, predict, score } from "./regression.js";

export const DRY_THRESHOLD = 400; // same "thirsty" line as the pot's face (firmware lcd.h)
const BUCKET_MS = 10 * 60_000; // readings are averaged into 10-minute steps
const HOUR = 3600_000;
const WATER_JUMP = 250; // moisture up this much within 30 min = watered
const SETTLE_H = 3; // after watering, excess water drains for a while: skipped
const RETRAIN_MS = 10 * 60_000;
const HISTORY_DAYS = 30; // how far back models learn from
const CHART_DAYS = 14; // how much the dashboard shows

type Bucket = { ts: number; temp: number | null; humidity: number | null; lux: number | null; moisture: number | null };
type Point = { ts: number; moisture: number };

const FEATURES = ["temp", "humidity", "lux", "moisture"] as const;
// how each feature is fed to the model (light and moisture scaled to thousands)
const features = (temp: number, humidity: number, lux: number, moisture: number) => [1, temp, humidity, lux / 1000, moisture / 1000];

// ---------- loading ----------

function loadBuckets(potId: string) {
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM readings WHERE pot_id=? AND simulated=1`).get(potId) as { n: number };
  const simulated = n > 0;
  const buckets = db
    .prepare(
      `SELECT (ts / ${BUCKET_MS}) * ${BUCKET_MS} AS ts, AVG(temp) AS temp, AVG(humidity) AS humidity,
              AVG(lux) AS lux, AVG(moisture) AS moisture
         FROM readings WHERE pot_id=? AND simulated=? AND ts>=?
         GROUP BY ts / ${BUCKET_MS} ORDER BY 1`,
    )
    .all(potId, simulated ? 1 : 0, Date.now() - HISTORY_DAYS * 24 * HOUR) as Bucket[];
  return { source: simulated ? ("simulated" as const) : ("real" as const), buckets };
}

// Times the moisture jumped up (someone watered it).
function findWaterings(b: Bucket[]) {
  const out: number[] = [];
  for (let i = 3; i < b.length; i++) {
    const m = b[i]!.moisture;
    if (m === null) continue;
    const before = b.slice(i - 3, i).map((x) => x.moisture).filter((v): v is number => v !== null);
    if (before.length && m - Math.min(...before) >= WATER_JUMP && (!out.length || b[i]!.ts - out[out.length - 1]! > 6 * HOUR)) {
      out.push(b[i]!.ts);
    }
  }
  return out;
}

// ---------- model 1: trend line since the last watering ----------

function trendModel(b: Bucket[], waterings: number[]) {
  const lastWater = waterings[waterings.length - 1] ?? b[0]?.ts ?? 0;
  let pts = b.filter((x) => x.moisture !== null && x.ts >= lastWater + SETTLE_H * HOUR) as Point[];
  if (pts.length < 6) pts = b.filter((x) => x.moisture !== null && x.ts >= lastWater) as Point[];
  if (pts.length < 6) return null;

  const t0 = pts[0]!.ts;
  const X = pts.map((p) => [1, (p.ts - t0) / HOUR]);
  const y = pts.map((p) => p.moisture);
  const coef = fitLinear(X, y, 0);
  const fit = score(coef, X, y);
  const [intercept, perHour] = coef as [number, number];

  // when the line crosses the thirsty line
  let dryAt: number | null = null;
  if (perHour < -0.5) dryAt = t0 + ((DRY_THRESHOLD - intercept) / perHour) * HOUR;
  const lineEnd = Math.max(pts[pts.length - 1]!.ts, Math.min(dryAt ?? 0, pts[pts.length - 1]!.ts + 14 * 24 * HOUR));
  const at = (ts: number) => intercept + perHour * ((ts - t0) / HOUR);

  return {
    since: lastWater,
    perHour: round(perHour, 2),
    perDay: Math.round(perHour * 24),
    r2: round(fit.r2, 3),
    points: pts.length,
    dryAt,
    line: [
      { ts: t0, moisture: Math.round(at(t0)) },
      { ts: lineEnd, moisture: Math.round(at(lineEnd)) },
    ],
  };
}

// ---------- model 2: drying rate from the conditions ----------

function rateModel(b: Bucket[], waterings: number[]) {
  // Samples: how fast the moisture fell over a 4-hour window (the slope of a
  // little straight line through those readings, which smooths out sensor
  // noise), and the average conditions during it. Windows touching a watering
  // are skipped. Windows overlap: one starts every 30 minutes.
  const X: number[][] = [];
  const y: number[] = [];
  const W = 12; // buckets each side = 2 hours
  for (let i = W; i < b.length - W; i += 3) {
    const win = b.slice(i - W, i + W + 1);
    if (win[win.length - 1]!.ts - win[0]!.ts !== 2 * W * BUCKET_MS) continue; // gap in the data
    if (win.some((x) => x.moisture === null || x.temp === null || x.humidity === null || x.lux === null)) continue;
    const mid = b[i]!;
    if (mid.moisture! < DRY_THRESHOLD - 80) continue; // bone dry: barely changes, not useful
    if (waterings.some((w) => w > win[0]!.ts - SETTLE_H * HOUR && w <= win[win.length - 1]!.ts)) continue;
    const slope = fitLinear(win.map((x) => [1, (x.ts - mid.ts) / HOUR]), win.map((x) => x.moisture!), 0)[1]!;
    const mean = (f: "temp" | "humidity" | "lux") => win.reduce((s, x) => s + x[f]!, 0) / win.length;
    X.push(features(mean("temp"), mean("humidity"), mean("lux"), mid.moisture!));
    y.push(-slope); // moisture lost per hour
  }
  if (X.length < 60) return null; // not enough history to learn from (~2 days)

  // train on the oldest 80%, test on the newest 20% (data it hasn't seen)
  const cut = Math.floor(X.length * 0.8);
  const tested = score(fitLinear(X.slice(0, cut), y.slice(0, cut)), X.slice(cut), y.slice(cut));
  const avgRate = y.reduce((s, v) => s + v, 0) / y.length;
  // the deployed model then learns from all of it
  const coef = fitLinear(X, y);

  return {
    coef,
    equation: `rate = ${coef.map((c, i) => `${round(c, 3)}${i ? "·" + ["temp", "humidity", "lux/1000", "moisture/1000"][i - 1] : ""}`).join(" + ")}`,
    test: { r2: round(tested.r2, 3), mae: round(tested.mae, 2), samples: y.length - cut },
    trainSamples: cut,
    avgRatePerHour: round(avgRate, 2),
    // what each feature does to the drying speed, for a typical change
    effects: [
      { feature: "temp", change: "+1 °C", perHour: round(coef[1]!, 2) },
      { feature: "humidity", change: "+10 %", perHour: round(coef[2]! * 10, 2) },
      { feature: "lux", change: "+500 lux", perHour: round(coef[3]! * 0.5, 2) },
      { feature: "moisture", change: "+500", perHour: round(coef[4]! * 0.5, 2) },
    ],
  };
}

// A typical day for this pot: average conditions at each hour, last 7 days.
function typicalDay(b: Bucket[]) {
  const since = (b[b.length - 1]?.ts ?? 0) - 7 * 24 * HOUR;
  const hours = Array.from({ length: 24 }, () => ({ temp: 0, humidity: 0, lux: 0, n: 0 }));
  for (const x of b) {
    if (x.ts < since || x.temp === null || x.humidity === null || x.lux === null) continue;
    const h = hours[new Date(x.ts).getHours()]!;
    h.temp += x.temp; h.humidity += x.humidity; h.lux += x.lux; h.n++;
  }
  return hours.map((h) => (h.n ? { temp: h.temp / h.n, humidity: h.humidity / h.n, lux: h.lux / h.n } : null));
}

// Walks forward from the latest reading until the soil reaches the thirsty line.
function forecast(b: Bucket[], coef: number[]) {
  const recent = b.filter((x) => x.moisture !== null).slice(-3) as Point[];
  if (!recent.length) return null;
  let m = recent.reduce((s, p) => s + p.moisture, 0) / recent.length;
  let t = recent[recent.length - 1]!.ts;
  const day = typicalDay(b);
  const points: Point[] = [{ ts: t, moisture: Math.round(m) }];
  if (m < DRY_THRESHOLD) return { dryAt: t, points };

  for (let step = 0; step < 14 * 24 * 6; step++) {
    const h = day[new Date(t).getHours()] ?? day.find(Boolean);
    if (!h) return null;
    const rate = Math.max(0.3, predict(coef, features(h.temp, h.humidity, h.lux, m)));
    m -= rate / 6;
    t += BUCKET_MS;
    if (step % 6 === 5 || m < DRY_THRESHOLD) points.push({ ts: t, moisture: Math.round(m) });
    if (m < DRY_THRESHOLD) return { dryAt: t, points };
  }
  return { dryAt: null, points }; // not within two weeks
}

// ---------- history summaries ----------

function daily(b: Bucket[]) {
  const since = Date.now() - CHART_DAYS * 24 * HOUR;
  const days = new Map<string, Bucket[]>();
  for (const x of b) {
    if (x.ts < since) continue;
    const d = new Date(x.ts);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    (days.get(key) ?? days.set(key, []).get(key)!).push(x);
  }
  return [...days].map(([day, xs]) => {
    const vals = (f: keyof Bucket) => xs.map((x) => x[f]).filter((v): v is number => v !== null);
    const temps = vals("temp"), moist = vals("moisture"), lux = vals("lux");
    const comfy = xs.filter((x) => x.moisture !== null && x.moisture >= DRY_THRESHOLD && x.moisture <= 1800 &&
      (x.temp === null || (x.temp >= 15 && x.temp <= 30))).length;
    return {
      day,
      lightHours: round(lux.filter((v) => v >= 50).length / 6, 1), // 50+ lux = daylight-ish
      tempMin: temps.length ? round(Math.min(...temps), 1) : null,
      tempMax: temps.length ? round(Math.max(...temps), 1) : null,
      tempAvg: temps.length ? round(temps.reduce((s, v) => s + v, 0) / temps.length, 1) : null,
      moistureMin: moist.length ? Math.round(Math.min(...moist)) : null,
      thirstyHours: round(moist.filter((v) => v < DRY_THRESHOLD).length / 6, 1),
      happyPct: Math.round((comfy / (moist.length || 1)) * 100),
    };
  });
}

// Hourly averages for the chart.
function hourly(b: Bucket[]) {
  const since = Date.now() - CHART_DAYS * 24 * HOUR;
  const hours = new Map<number, Bucket[]>();
  for (const x of b) {
    if (x.ts < since) continue;
    const h = Math.floor(x.ts / HOUR) * HOUR;
    (hours.get(h) ?? hours.set(h, []).get(h)!).push(x);
  }
  const avg = (xs: Bucket[], f: (typeof FEATURES)[number]) => {
    const v = xs.map((x) => x[f]).filter((n): n is number => n !== null);
    return v.length ? round(v.reduce((s, n) => s + n, 0) / v.length, 1) : null;
  };
  return [...hours].map(([ts, xs]) => ({
    ts,
    moisture: avg(xs, "moisture"),
    temp: avg(xs, "temp"),
    humidity: avg(xs, "humidity"),
    lux: avg(xs, "lux"),
  }));
}

// ---------- training + serving ----------

export type Analytics = ReturnType<typeof train>;
const cache = new Map<string, { at: number; result: Analytics }>();

export function train(potId: string) {
  const started = performance.now();
  const { source, buckets } = loadBuckets(potId);
  const waterings = findWaterings(buckets);
  const trend = trendModel(buckets, waterings);
  const model = rateModel(buckets, waterings);
  const fc = model ? forecast(buckets, model.coef) : null;

  // pick the prediction: the drying-rate model if it tests well
  const useModel = !!(model && fc && model.test.r2 >= 0.25);
  let dryAt = useModel ? fc!.dryAt : (trend?.dryAt ?? null);
  // already thirsty: when did it cross the line? (how overdue it is)
  const since = waterings[waterings.length - 1] ?? 0;
  const crossed = buckets.find((x) => x.ts >= since && x.moisture !== null && x.moisture < DRY_THRESHOLD);
  const last = [...buckets].reverse().find((x) => x.moisture !== null);
  if (crossed && last && last.moisture! < DRY_THRESHOLD) dryAt = crossed.ts;
  const gaps = waterings.slice(1).map((w, i) => (w - waterings[i]!) / HOUR);

  const result = {
    potId,
    source,
    trainedAt: Date.now(),
    trainMs: Math.round(performance.now() - started),
    threshold: DRY_THRESHOLD,
    readings: buckets.length, // 10-minute steps of history used
    from: buckets[0]?.ts ?? null,
    to: buckets[buckets.length - 1]?.ts ?? null,
    latestMoisture: [...buckets].reverse().find((x) => x.moisture !== null)?.moisture ?? null,
    prediction: {
      method: useModel ? ("model" as const) : trend ? ("trend" as const) : ("none" as const),
      dryAt,
      hoursLeft: dryAt === null ? null : round((dryAt - Date.now()) / HOUR, 1),
    },
    trend,
    model: model && { ...model, coef: model.coef.map((c) => round(c, 5)) },
    forecast: fc?.points ?? [],
    waterings: waterings.filter((w) => w >= Date.now() - CHART_DAYS * 24 * HOUR),
    avgDaysBetweenWaterings: gaps.length ? round(gaps.reduce((s, g) => s + g, 0) / gaps.length / 24, 1) : null,
    lastWatered: waterings[waterings.length - 1] ?? null,
    series: hourly(buckets),
    daily: daily(buckets),
  };

  if (model) {
    db.prepare(
      `INSERT INTO models (pot_id, trained_at, model) VALUES (?, ?, ?)
       ON CONFLICT(pot_id) DO UPDATE SET trained_at=excluded.trained_at, model=excluded.model`,
    ).run(potId, result.trainedAt, JSON.stringify({ source, ...result.model }));
  }
  cache.set(potId, { at: Date.now(), result });
  return result;
}

export function getAnalytics(potId: string) {
  const hit = cache.get(potId);
  return hit && Date.now() - hit.at < RETRAIN_MS ? hit.result : train(potId);
}

export function forgetAnalytics(potId: string) {
  cache.delete(potId);
}

export function initAnalytics() {
  const retrainAll = () => {
    for (const p of listPots()) {
      try {
        const r = train(p.id);
        if (r.model) {
          console.log(
            `analytics: ${p.id} retrained on ${r.model.trainSamples} samples (${r.source}), ` +
              `test R² ${r.model.test.r2}, ${r.trainMs} ms`,
          );
        }
      } catch (err) {
        console.error(`analytics: ${p.id} failed:`, err);
      }
    }
  };
  retrainAll();
  setInterval(retrainAll, RETRAIN_MS);
}

const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places;
