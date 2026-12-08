import { VOICES } from "../voice/voices.js";
import { db } from "./index.js";

// A pot counts as online if we heard from it recently (readings arrive every
// 10 s) and it didn't send "offline" (its MQTT last will). Works for cable
// mode too, where the bridge forwards readings but no status messages.
const ONLINE_WINDOW_MS = 35_000;

export type PotRow = {
  id: string;
  name: string | null;
  preset: string;
  custom_personality: string | null;
  voice: string | null;
  status: string | null;
  first_seen: number;
  last_seen: number;
};

// Called whenever any message from a pot arrives: adds new pots automatically.
export function touchPot(potId: string, status?: string) {
  const now = Date.now();
  db.prepare(
    `INSERT INTO pots (id, first_seen, last_seen, status) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen,
       status = COALESCE(excluded.status, CASE WHEN status = 'offline' THEN NULL ELSE status END)`,
  ).run(potId, now, now, status ?? null);
}

export function getPot(potId: string) {
  return db.prepare(`SELECT * FROM pots WHERE id = ?`).get(potId) as PotRow | undefined;
}

export function listPots() {
  return db.prepare(`SELECT * FROM pots ORDER BY first_seen`).all() as PotRow[];
}

export function isOnline(pot: PotRow) {
  return pot.status !== "offline" && Date.now() - pot.last_seen < ONLINE_WINDOW_MS;
}

export function updatePotSettings(
  potId: string,
  settings: {
    name?: string | null;
    preset?: string;
    customPersonality?: string | null;
    voice?: string | null;
  },
) {
  const pot = getPot(potId);
  if (!pot) return undefined;
  db.prepare(
    `UPDATE pots SET name = ?, preset = ?, custom_personality = ?, voice = ? WHERE id = ?`,
  ).run(
    settings.name !== undefined ? settings.name : pot.name,
    settings.preset ?? pot.preset,
    settings.customPersonality !== undefined ? settings.customPersonality : pot.custom_personality,
    settings.voice !== undefined ? settings.voice : pot.voice,
    potId,
  );
  return getPot(potId);
}

// Forget a pot entirely (e.g. an old test id). It comes back if it sends again.
export function deletePot(potId: string) {
  db.prepare(`DELETE FROM pots WHERE id = ?`).run(potId);
  db.prepare(`DELETE FROM memory WHERE pot_id = ?`).run(potId);
  db.prepare(`DELETE FROM readings WHERE pot_id = ?`).run(potId);
  db.prepare(`DELETE FROM models WHERE pot_id = ?`).run(potId);
}

export const potName = (pot: PotRow) => pot.name?.trim() || pot.id;

// The pot's chosen voice, or a different default for each pot (in the order
// they first connected) so plants talking to each other sound different.
export function voiceFor(pot: PotRow) {
  if (pot.voice) return pot.voice;
  const i = listPots().findIndex((p) => p.id === pot.id);
  return VOICES[Math.max(0, i) % VOICES.length]!;
}
