import { calculateMoistureTrend } from "./moistureTrend.js";
import type { Reading } from "../types.ts";

const now = Date.now();
const hour = 60 * 60 * 1000;

function test(
  name: string,
  readings: Reading[],
  expectedRate: number,
  expectedDirection: string
) {
  const result = calculateMoistureTrend(readings, "plant1");

  console.log(`\nTEST: ${name}`);
  console.log(result);

  const passed =
    result.ratePerHour !== null &&
    Math.abs(result.ratePerHour - expectedRate) < 0.01 &&
    result.direction === expectedDirection;

  console.log(passed ? "PASS" : "FAIL");
}

test(
  "Soil drying",
  [
    { potId: "plant1", moisture: 60, ts: now - 3 * hour },
    { potId: "plant1", moisture: 55, ts: now - 2 * hour },
    { potId: "plant1", moisture: 50, ts: now - hour },
    { potId: "plant1", moisture: 45, ts: now }
  ],
  -5,
  "drying"
);

test(
  "Soil wetting",
  [
    { potId: "plant1", moisture: 40, ts: now - hour },
    { potId: "plant1", moisture: 70, ts: now }
  ],
  30,
  "wetting"
);

test(
  "Stable moisture",
  [
    { potId: "plant1", moisture: 50, ts: now - hour },
    { potId: "plant1", moisture: 50, ts: now }
  ],
  0,
  "stable"
);

test(
  "Slow drying",
  [
    { potId: "plant1", moisture: 60, ts: now - 2 * hour },
    { potId: "plant1", moisture: 58, ts: now }
  ],
  -1,
  "drying"
);
