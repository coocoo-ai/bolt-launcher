INSERT INTO cosmetics (id, name, slot, asset_url, enabled)
VALUES (
  'star-cape',
  'Star Cape',
  'cape',
  'https://api.boltbackend.workers.dev/assets/star-cape.png',
  1
)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  slot = excluded.slot,
  asset_url = excluded.asset_url,
  enabled = 1;

INSERT OR IGNORE INTO cosmetic_ownership (player_uuid, cosmetic_id)
VALUES ('d2bf9ec3718c45a0b4fa40967edf6d7e', 'star-cape');
