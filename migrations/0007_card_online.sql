CREATE TABLE IF NOT EXISTS card_queue (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  nickname TEXT NOT NULL,
  game_id TEXT,
  color TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS card_games (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE,
  status TEXT NOT NULL,
  state TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  white_token_hash TEXT,
  black_token_hash TEXT,
  white_name TEXT,
  black_name TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
