import Database from "better-sqlite3";
import fs from "fs";

export const db: Database.Database = new Database("pot.db");
db.pragma("journal_mode = WAL");

export function initDb() {
  db.exec(fs.readFileSync("src/db/schema.sql", "utf-8"));
}
