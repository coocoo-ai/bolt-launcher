CREATE TABLE IF NOT EXISTS player_minecraft_capes (
  player_uuid TEXT PRIMARY KEY NOT NULL
    REFERENCES player_identities (player_uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL CHECK (length(cape_id) BETWEEN 32 AND 36),
  asset_url TEXT NOT NULL CHECK (
    asset_url GLOB 'https://textures.minecraft.net/texture/[a-f0-9]*'
  ),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
