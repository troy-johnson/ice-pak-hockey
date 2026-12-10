-- Bond registration: who has registered with the rink for a League Season at Mammoth Ice Center.
-- Bond has no public data, so a Manager pastes the Bond roster or marks a Player by hand.

CREATE TABLE bond_registrations (
  league_season_id INTEGER NOT NULL REFERENCES league_seasons (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  -- The date that the Player joined the Bond roster, 'YYYY-MM-DD'.
  registered_on TEXT NOT NULL,
  PRIMARY KEY (league_season_id, player_id)
) WITHOUT ROWID;

ALTER TABLE league_seasons ADD COLUMN bond_invite_url TEXT NOT NULL DEFAULT '';
ALTER TABLE league_seasons ADD COLUMN register_by TEXT;
