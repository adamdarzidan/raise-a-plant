import Database from "better-sqlite3";
import fs from "fs";

export const db: Database.Database = new Database("pot.db");
db.pragma("journal_mode = WAL");

export function initDb() {
  db.exec(fs.readFileSync("src/db/schema.sql", "utf-8"));
  // columns added after the first version (an existing pot.db gets them here)
  addColumn("pots", "voice", "TEXT");
  addColumn("memory", "with_who", "TEXT");
  addColumn("readings", "simulated", "INTEGER NOT NULL DEFAULT 0");
}

function addColumn(table: string, column: string, type: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
