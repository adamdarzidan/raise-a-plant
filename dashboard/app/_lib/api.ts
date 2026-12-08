// Everything the dashboard needs from the server (server/src/api/index.ts).

// The server runs on port 4000 of the same computer that serves this page,
// so this also works when you open the dashboard from a phone on the hotspot.
export function apiBase() {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  const host = typeof window === "undefined" ? "localhost" : window.location.hostname;
  return `http://${host}:4000`;
}

export type Reading = {
  id: number;
  pot_id: string;
  ts: number;
  temp: number | null;
  humidity: number | null;
  lux: number | null;
  moisture: number | null;
  soil_temp: number | null;
};

export type Pot = {
  id: string;
  name: string | null;
  preset: string; // a preset id, or "custom"
  customPersonality: string | null;
  voice: string; // Kokoro voice it speaks with
  online: boolean;
  lastSeen: number;
  firstSeen: number;
  latest: Reading | null;
  memoryBytes: number;
  lastEmotion: { emotion: string; ts: number } | null; // its latest reply's face
};

export type Preset = { id: string; label: string; prompt: string };

export type PotsResponse = {
  pots: Pot[];
  presets: Preset[];
  defaultPreset: string;
  emotions: string[];
  voices: string[];
  memoryLimitBytes: number;
};

export type Memory = {
  id: number;
  ts: number;
  heard: string;
  reply: string;
  emotion: string;
  with_who: string | null; // null = a human, "sensors" = it noticed a change, else a pot id
};

export type ChatLine = { potId: string; name: string; say: string; emotion: string; ts: number };
export type Chatter = {
  chat: {
    id: string;
    pots: [string, string];
    lines: ChatLine[];
    status: "running" | "finished" | "interrupted" | "failed";
    reason?: string;
    startedBy: "dashboard" | "auto";
    startedAt: number;
  } | null;
  auto: boolean;
  everyMin: number;
  remarks: boolean; // plants comment on big sensor changes
  humanTalking: boolean;
};

// Watering prediction + history (server/src/analytics).
export type MoisturePoint = { ts: number; moisture: number };
export type Analytics = {
  potId: string;
  source: "simulated" | "real"; // simulated = made-up test data
  trainedAt: number;
  trainMs: number;
  threshold: number; // below this moisture = thirsty
  readings: number;
  from: number | null;
  to: number | null;
  latestMoisture: number | null;
  prediction: { method: "model" | "trend" | "none"; dryAt: number | null; hoursLeft: number | null };
  trend: {
    since: number;
    perHour: number;
    perDay: number;
    r2: number;
    points: number;
    dryAt: number | null;
    line: MoisturePoint[];
  } | null;
  model: {
    coef: number[];
    equation: string;
    test: { r2: number; mae: number; samples: number };
    trainSamples: number;
    avgRatePerHour: number;
    effects: { feature: string; change: string; perHour: number }[];
  } | null;
  forecast: MoisturePoint[];
  waterings: number[];
  avgDaysBetweenWaterings: number | null;
  lastWatered: number | null;
  series: { ts: number; moisture: number | null; temp: number | null; humidity: number | null; lux: number | null }[];
  daily: {
    day: string; // YYYY-MM-DD
    lightHours: number;
    tempMin: number | null;
    tempMax: number | null;
    tempAvg: number | null;
    moistureMin: number | null;
    thirstyHours: number;
    happyPct: number;
  }[];
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  pots: () => call<PotsResponse>("/api/pots"),
  readings: (potId: string) => call<Reading[]>(`/api/pots/${potId}/readings`),
  saveSettings: (
    potId: string,
    settings: {
      name?: string | null;
      preset?: string;
      customPersonality?: string | null;
      voice?: string | null;
    },
  ) => call<Pot>(`/api/pots/${potId}`, { method: "PUT", body: JSON.stringify(settings) }),
  forget: (potId: string) => call<{ ok: true }>(`/api/pots/${potId}`, { method: "DELETE" }),
  memory: (potId: string) => call<Memory[]>(`/api/pots/${potId}/memory`),
  clearMemory: (potId: string) =>
    call<{ ok: true }>(`/api/pots/${potId}/memory`, { method: "DELETE" }),
  chat: (potId: string, text: string) =>
    call<{ heard: string; reply: string; emotion: string }>(`/api/pots/${potId}/chat`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  analytics: (potId: string, retrain = false) =>
    call<Analytics>(`/api/pots/${potId}/analytics${retrain ? "?retrain=1" : ""}`),
  simulate: (potId: string, days = 21) =>
    call<{ rows: number; place: string; analytics: Analytics }>(`/api/pots/${potId}/analytics/simulate`, {
      method: "POST",
      body: JSON.stringify({ days }),
    }),
  clearSimulated: (potId: string) =>
    call<{ removed: number; analytics: Analytics }>(`/api/pots/${potId}/analytics/simulate`, { method: "DELETE" }),
  chatter: () => call<Chatter>("/api/chatter"),
  startChatter: (a: string, b: string) =>
    call<unknown>("/api/chatter/start", { method: "POST", body: JSON.stringify({ a, b }) }),
  stopChatter: () => call<Chatter>("/api/chatter/stop", { method: "POST" }),
  chatterSettings: (s: { auto?: boolean; everyMin?: number; remarks?: boolean }) =>
    call<Chatter>("/api/chatter/settings", { method: "PUT", body: JSON.stringify(s) }),
};

// Shown next to each emotion name (the pot itself draws them on its OLED).
export const EMOJI: Record<string, string> = {
  neutral: "😐", happy: "🙂", excited: "🤩", laughing: "😂", love: "🥰",
  smug: "😏", evil: "😈", angry: "😠", furious: "🤬", sad: "😢", crying: "😭",
  scared: "😨", surprised: "😮", confused: "😕", sleepy: "😴", curious: "🤔",
  embarrassed: "😳",
};

export const potLabel = (pot: Pot) => pot.name?.trim() || pot.id;
