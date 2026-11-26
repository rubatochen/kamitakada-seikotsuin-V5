CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  menu_id TEXT NOT NULL DEFAULT 'seikotsu',
  lane_id TEXT NOT NULL DEFAULT 'L1'
);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(date);
-- One confirmed booking per start time per lane (枠).
CREATE UNIQUE INDEX IF NOT EXISTS idx_active_slot_lane ON appointments(date, time, lane_id) WHERE status = 'confirmed';

CREATE TABLE IF NOT EXISTS breaks (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  created_at TEXT NOT NULL,
  lane_id TEXT  -- NULL = applies to every lane
);
CREATE INDEX IF NOT EXISTS idx_breaks_date ON breaks(date);

CREATE TABLE IF NOT EXISTS holidays (
  date TEXT PRIMARY KEY,
  reason TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

INSERT OR IGNORE INTO settings(key,value) VALUES
('business_hours','{"0":null,"1":["10:00","19:00"],"2":["10:00","19:00"],"3":["10:00","19:00"],"4":["10:00","19:00"],"5":["10:00","19:00"],"6":["10:00","19:00"]}'),
('slot_minutes','30');

-- Staff login brute-force protection (also created automatically on first login).
CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_login_failures_at ON login_failures(at);

-- Staff devices that receive push notifications (also created automatically).
CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'ja', label TEXT, created_at TEXT NOT NULL, fail_count INTEGER NOT NULL DEFAULT 0);
