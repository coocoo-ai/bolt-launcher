CREATE TABLE IF NOT EXISTS player_minecraft_cape_ownership (
  player_uuid TEXT NOT NULL
    REFERENCES player_identities (player_uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL CHECK (length(cape_id) = 36),
  alias TEXT NOT NULL DEFAULT '',
  asset_url TEXT NOT NULL CHECK (
    asset_url GLOB 'https://textures.minecraft.net/texture/[a-f0-9]*'
  ),
  PRIMARY KEY (player_uuid, cape_id)
);

CREATE TABLE IF NOT EXISTS player_minecraft_cape_syncs (
  player_uuid TEXT PRIMARY KEY NOT NULL
    REFERENCES player_identities (player_uuid) ON DELETE CASCADE,
  synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
