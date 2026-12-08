import type { Pot, Reading } from "./api";

// Mirrors the pot: thresholds and colours match firmware/src/lcd.cpp.
const DRY = 400, SOGGY = 1800, HOT_C = 30, COLD_C = 15, DARK_LUX = 5;
const TALKING_MS = 60_000; // a reply this recent: show its emotion

export function environmentMood(r: Reading | null) {
  if (!r) return "neutral";
  if (r.moisture !== null && r.moisture < DRY) return "thirsty";
  if (r.temp !== null && r.temp > HOT_C) return "hot";
  if (r.temp !== null && r.temp < COLD_C) return "cold";
  if (r.moisture !== null && r.moisture > SOGGY) return "soggy";
  if (r.lux !== null && r.lux < DARK_LUX) return "sleepy";
  return "content";
}

export function potMood(pot: Pot, now: number) {
  if (now && pot.lastEmotion && now - pot.lastEmotion.ts < TALKING_MS) return pot.lastEmotion.emotion;
  return environmentMood(pot.latest);
}

// The pot's mood light colour for each face (CSS colour)
export const MOOD_COLOR: Record<string, string> = {
  neutral: "var(--color-mist)",
  happy: "var(--color-lime)",
  content: "var(--color-leaf)",
  excited: "var(--color-gold)",
  laughing: "var(--color-gold)",
  love: "var(--color-ruby)",
  smug: "var(--color-plum)",
  evil: "var(--color-plum)",
  angry: "var(--color-ruby)",
  furious: "var(--color-ruby)",
  sad: "var(--color-cobalt)",
  crying: "var(--color-sky)",
  scared: "var(--color-ice)",
  surprised: "var(--color-snow)",
  confused: "var(--color-ember)",
  sleepy: "var(--color-navy)",
  curious: "var(--color-ice)",
  embarrassed: "var(--color-ember)",
  thirsty: "var(--color-ember)",
  hot: "var(--color-ruby)",
  cold: "var(--color-sky)",
  soggy: "var(--color-teal)",
};

export const MOOD_LABEL: Record<string, string> = {
  content: "feeling good",
  thirsty: "thirsty!",
  hot: "too hot",
  cold: "chilly",
  soggy: "soggy roots",
  sleepy: "sleeping",
};
