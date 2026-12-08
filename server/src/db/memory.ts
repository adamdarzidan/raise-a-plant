import { db } from "./index.js";

// Each plant remembers its recent conversations, newest kept, oldest dropped.
// 16 KB of text is roughly 4,000 tokens, or about 100 back-and-forths: plenty
// for the plant to remember you, while keeping every Claude call fast and cheap.
export const MEMORY_LIMIT_BYTES = 16 * 1024;

export type MemoryRow = {
  id: number;
  pot_id: string;
  ts: number;
  heard: string;
  reply: string;
  emotion: string;
  with_who: string | null; // null = a human, else the other plant's pot id
};

const size = (heard: string, reply: string) =>
  Buffer.byteLength(heard) + Buffer.byteLength(reply);

// Oldest first, the order Claude should read them in.
export function getMemory(potId: string) {
  return db
    .prepare(`SELECT * FROM memory WHERE pot_id = ? ORDER BY id`)
    .all(potId) as MemoryRow[];
}

export function memoryBytes(potId: string) {
  return getMemory(potId).reduce((sum, m) => sum + size(m.heard, m.reply), 0);
}

export function remember(
  potId: string,
  heard: string,
  reply: string,
  emotion: string,
  withWho: string | null = null,
) {
  db.prepare(
    `INSERT INTO memory (pot_id, ts, heard, reply, emotion, with_who) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(potId, Date.now(), heard, reply, emotion, withWho);

  // over the cap? drop the oldest exchanges until it fits
  const rows = getMemory(potId);
  let total = rows.reduce((sum, m) => sum + size(m.heard, m.reply), 0);
  const drop = db.prepare(`DELETE FROM memory WHERE id = ?`);
  for (const m of rows) {
    if (total <= MEMORY_LIMIT_BYTES) break;
    drop.run(m.id);
    total -= size(m.heard, m.reply);
  }
}

export function clearMemory(potId: string) {
  db.prepare(`DELETE FROM memory WHERE pot_id = ?`).run(potId);
}

// The most recent exchange (the dashboard shows the face it made)
export function lastExchange(potId: string) {
  return db
    .prepare(`SELECT * FROM memory WHERE pot_id = ? ORDER BY id DESC LIMIT 1`)
    .get(potId) as MemoryRow | undefined;
}
