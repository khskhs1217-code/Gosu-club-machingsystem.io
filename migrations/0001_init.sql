CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  identity_key TEXT NOT NULL,
  nickname TEXT NOT NULL,
  chess_id TEXT NOT NULL,
  rating_type TEXT NOT NULL,
  rating INTEGER NOT NULL,
  cond_text TEXT NOT NULL DEFAULT '',
  cond_min INTEGER,
  cond_max INTEGER,
  special_tags TEXT NOT NULL DEFAULT '[]',
  special_text TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'any',
  time_control TEXT NOT NULL DEFAULT 'any',
  status TEXT NOT NULL DEFAULT 'waiting',
  target_id TEXT,
  auto_cancel_at INTEGER,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status, created_at);
CREATE INDEX IF NOT EXISTS idx_requests_identity ON requests(identity_key);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at INTEGER,
  winner TEXT,
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  text TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_request ON notifications(request_id, created_at);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_match ON messages(match_id, created_at);
CREATE TABLE IF NOT EXISTS blocks (
  blocker_key TEXT NOT NULL,
  blocked_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_key, blocked_key)
);
