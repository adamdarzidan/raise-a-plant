CREATE TABLE IF NOT EXISTS readings (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    pot_id    TEXT    NOT NULL,
    ts        INTEGER NOT NULL,      
    temp      REAL,
    humidity  REAL,
    lux       REAL,
    moisture  INTEGER,
    soil_temp REAL,
    simulated INTEGER NOT NULL DEFAULT 0  -- 1 = made-up test data (npm run simulate)
  );

CREATE INDEX IF NOT EXISTS idx_readings_pot_ts ON readings (pot_id, ts);

-- One row per plant that has ever talked to the server (found via MQTT).
-- preset = one of the ready-made personalities in src/ai/personalities.ts,
-- or "custom" to use custom_personality (typed in on the dashboard).
CREATE TABLE IF NOT EXISTS pots (
    id                 TEXT PRIMARY KEY,
    name               TEXT,
    preset             TEXT NOT NULL DEFAULT 'villain',
    custom_personality TEXT,
    voice              TEXT,       -- Kokoro voice; NULL = picked automatically
    status      TEXT,              -- last pots/<id>/status message ("online"/"offline")
    first_seen  INTEGER NOT NULL,
    last_seen   INTEGER NOT NULL
  );

-- Each plant's conversation memory: one row per exchange.
-- Capped per pot (MEMORY_LIMIT_BYTES in src/db/memory.ts); oldest rows go first.
CREATE TABLE IF NOT EXISTS memory (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    pot_id   TEXT    NOT NULL,
    ts       INTEGER NOT NULL,
    heard    TEXT    NOT NULL,     -- what the human said
    reply    TEXT    NOT NULL,     -- what the plant said back
    emotion  TEXT    NOT NULL,     -- face it showed while saying it
    with_who TEXT                  -- NULL = a human; else the other plant's pot id
  );

CREATE INDEX IF NOT EXISTS idx_memory_pot ON memory (pot_id, id);


-- Server-wide settings (e.g. plants chatting on their own), key -> JSON value
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

-- The watering-prediction model trained for each pot (src/analytics), kept so
-- you can see what's deployed. Retrained every 10 minutes.
CREATE TABLE IF NOT EXISTS models (
    pot_id     TEXT PRIMARY KEY,
    trained_at INTEGER NOT NULL,
    model      TEXT NOT NULL       -- JSON: coefficients + test scores
  );
