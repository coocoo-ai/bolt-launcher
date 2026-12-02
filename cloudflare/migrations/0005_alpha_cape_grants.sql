INSERT OR IGNORE INTO cosmetic_ownership (player_uuid, cosmetic_id)
SELECT player_uuid, 'test-cape'
FROM player_identities;
