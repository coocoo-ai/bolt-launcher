INSERT INTO cosmetics (id, name, slot, asset_url, enabled)
VALUES (
  'moon-cape',
  'Moon Cape',
  'cape',
  'https://api.boltbackend.workers.dev/assets/moon-cape.png',
  1
)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  slot = excluded.slot,
  asset_url = excluded.asset_url,
  enabled = 1;

DELETE FROM cosmetic_ownership
WHERE cosmetic_id = 'moon-cape'
  AND player_uuid != 'd2bf9ec3718c45a0b4fa40967edf6d7e';

INSERT OR IGNORE INTO cosmetic_ownership (player_uuid, cosmetic_id)
VALUES ('d2bf9ec3718c45a0b4fa40967edf6d7e', 'moon-cape');
