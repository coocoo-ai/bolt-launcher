CREATE TABLE IF NOT EXISTS player_identities (
  microsoft_sub TEXT NOT NULL UNIQUE CHECK (length(microsoft_sub) BETWEEN 1 AND 256),
  player_uuid TEXT NOT NULL UNIQUE CHECK (
    length(player_uuid) = 32 AND player_uuid NOT GLOB '*[^0-9a-f]*'
  ),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS identity_link_attempts (
  microsoft_sub TEXT PRIMARY KEY CHECK (length(microsoft_sub) BETWEEN 1 AND 256),
  attempted_at INTEGER NOT NULL
);
