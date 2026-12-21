-- Cloudflare D1 schema for 구석구석 여행 기록 (mirrors backend/main.py init_db)
-- Applied with: wrangler d1 migrations apply my-travel-map-db --remote

-- Remove the retired integration's generated placeholder restaurant data.
DROP TABLE IF EXISTS dfp_409a8935;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  place_name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  visit_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  emotion TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  memory_title TEXT NOT NULL DEFAULT '',
  place_category TEXT NOT NULL DEFAULT '여행지',
  companion TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL DEFAULT 0,
  is_private INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);

CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  region TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, title)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY,
  theme TEXT NOT NULL DEFAULT 'sand',
  font_scale TEXT NOT NULL DEFAULT 'normal',
  background TEXT NOT NULL DEFAULT 'paper',
  sidebar_style TEXT NOT NULL DEFAULT 'glass',
  density TEXT NOT NULL DEFAULT 'airy',
  card_style TEXT NOT NULL DEFAULT 'rounded',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_trips_user ON trips(user_id);

CREATE TABLE IF NOT EXISTS trip_memories (
  trip_id INTEGER NOT NULL,
  memory_id INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(trip_id, memory_id)
);
CREATE INDEX IF NOT EXISTS idx_trip_memories_trip ON trip_memories(trip_id);
