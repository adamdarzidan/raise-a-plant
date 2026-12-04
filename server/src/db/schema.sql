CREATE TABLE IF NOT EXISTS readings (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    pot_id    TEXT    NOT NULL,
    ts        INTEGER NOT NULL,      
    temp      REAL,
    humidity  REAL,
    lux       REAL,
    moisture  INTEGER,
    soil_temp REAL
  );

CREATE INDEX IF NOT EXISTS idx_readings_pot_ts ON readings (pot_id, ts);