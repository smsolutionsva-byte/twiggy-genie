CREATE TABLE IF NOT EXISTS commerce_sessions (
  token_hash TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
