ALTER TABLE player_identities
ADD COLUMN bolts INTEGER NOT NULL DEFAULT 0 CHECK (bolts >= 0);
