DROP TRIGGER IF EXISTS grant_mechanical_wings_to_new_players;

DELETE FROM cosmetic_ownership
WHERE cosmetic_id = 'mechanical-wings'
  AND player_uuid != 'd2bf9ec3718c45a0b4fa40967edf6d7e';

INSERT OR IGNORE INTO cosmetic_ownership (player_uuid, cosmetic_id)
VALUES ('d2bf9ec3718c45a0b4fa40967edf6d7e', 'mechanical-wings');
