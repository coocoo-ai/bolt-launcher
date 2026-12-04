INSERT INTO cosmetics (id, name, slot, asset_url, enabled)
VALUES (
  'mechanical-wings',
  'Mechanical Wings',
  'wings',
  'https://api.boltbackend.workers.dev/assets/mechanical-wings.png',
  1
)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  slot = excluded.slot,
  asset_url = excluded.asset_url,
  enabled = 1;

INSERT OR IGNORE INTO cosmetic_ownership (player_uuid, cosmetic_id)
SELECT player_uuid, 'mechanical-wings'
FROM player_identities;

CREATE TRIGGER IF NOT EXISTS grant_mechanical_wings_to_new_players
AFTER INSERT ON player_identities
BEGIN
  INSERT OR IGNORE INTO cosmetic_ownership (player_uuid, cosmetic_id)
  VALUES (NEW.player_uuid, 'mechanical-wings');
END;
