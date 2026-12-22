ALTER TABLE requests ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE requests ADD COLUMN verify_code TEXT;
ALTER TABLE requests ADD COLUMN verify_expires_at INTEGER;
CREATE TABLE IF NOT EXISTS verified_devices (
  identity_key TEXT NOT NULL,
  token_hash TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  verified_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (identity_key, token_hash, ip_hash)
);
CREATE TABLE IF NOT EXISTS server_secrets (key TEXT PRIMARY KEY, value TEXT NOT NULL);
