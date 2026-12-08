import type { Reading } from "../types.ts";

export type MoistureTrend = {
  potId: string;
  currentMoisture: number | null;
  change: number | null;
  ratePerHour: number | null;
  direction: "drying" | "wetting" | "stable" | "insufficient_data";
  conclusion: string;
};

export function calculateMoistureTrend(
  readings: Reading[],
  potId: string,
  windowHours: number = 3
): MoistureTrend {
  const insufficient: MoistureTrend = {
    potId,
    currentMoisture: null,
    change: null,
    ratePerHour: null,
    direction: "insufficient_data",
    conclusion: "Not enough sensor data to calculate moisture trend."
  };

  if (!Number.isFinite(windowHours) || windowHours <= 0) {
    return insufficient;
  }

  const validReadings = readings
    .filter(
      (r): r is Reading & { moisture: number; ts: number } =>
        r.potId === potId &&
        typeof r.moisture === "number" &&
        Number.isFinite(r.moisture) &&
        r.moisture >= 0 &&
        r.moisture <= 100 &&
        typeof r.ts === "number" &&
        Number.isFinite(r.ts) &&
        r.ts > 0
    )
    .sort((a, b) => a.ts - b.ts);

  if (validReadings.length < 2) {
    return {
      ...insufficient,
      currentMoisture:
        validReadings.length === 1
          ? validReadings[0]!.moisture
          : null
    };
  }

  // certain the element exists because you've already checked the array's length
  const latest = validReadings[validReadings.length - 1]!;

  const windowStart =
    latest.ts - windowHours * 60 * 60 * 1000;

  const recentReadings = validReadings.filter(
    r => r.ts >= windowStart
  );

  if (recentReadings.length < 2) {
    return {
      ...insufficient,
      currentMoisture: latest.moisture
    };
  }

  const first = recentReadings[0]!;
  const last = recentReadings[recentReadings.length - 1]!;

  const hoursElapsed =
    (last.ts - first.ts) / (60 * 60 * 1000);

  if (hoursElapsed <= 0) {
    return {
      ...insufficient,
      currentMoisture: latest.moisture
    };
  }

  const change = last.moisture - first.moisture;
  const ratePerHour = change / hoursElapsed;

  let direction: MoistureTrend["direction"];
  let conclusion: string;

  if (ratePerHour < -0.5) {
    direction = "drying";
    conclusion =
      `Soil moisture is decreasing by ${Math.abs(ratePerHour).toFixed(2)} percentage points per hour.`;
  } else if (ratePerHour > 0.5) {
    direction = "wetting";
    conclusion =
      `Soil moisture is increasing by ${ratePerHour.toFixed(2)} percentage points per hour.`;
  } else {
    direction = "stable";
    conclusion = "Soil moisture has remained relatively stable.";
  }

  return {
    potId,
    currentMoisture: last.moisture,
    change: Number(change.toFixed(2)),
    ratePerHour: Number(ratePerHour.toFixed(2)),
    direction,
    conclusion
  };
}
