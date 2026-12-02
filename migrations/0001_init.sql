-- Cấu trúc cơ sở dữ liệu D1 cho TÍNH TRƯỚC KHI TING
CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'in_progress',   -- in_progress | invalid | completed
  eligible INTEGER,                              -- NULL = chưa sàng lọc, 1 = đạt, 0 = không đạt
  started_at TEXT NOT NULL,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  last_step TEXT,
  answers TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_responses_status ON responses(status);

CREATE TABLE IF NOT EXISTS admin_users (
  username TEXT PRIMARY KEY,
  role TEXT NOT NULL,          -- admin | viewer
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  iterations INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
