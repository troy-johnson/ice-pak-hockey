-- The Site Snapshot: one row with all the data of the public pages, as JSON.
-- A public page reads this one row in place of each table, because D1 counts each row that a query reads.
-- A change to a source table adds 1 to the version. A snapshot with an old version is stale, and the next
-- public page makes it again. So a Manager save, the Calendar Feed, and an SQL import all make it stale.

CREATE TABLE site_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  -- 1 after a change since the last snapshot reads. Only the first change after the reads adds 1 to the
  -- version, so an import of many rows writes the version one time. D1 counts each written row.
  changed INTEGER NOT NULL DEFAULT 0 CHECK (changed IN (0, 1))
);

INSERT INTO site_version (id, version, changed) VALUES (1, 1, 1);

CREATE TABLE site_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- The site_version at the time of the reads.
  version INTEGER NOT NULL,
  data TEXT NOT NULL
);

CREATE TRIGGER leagues_insert_site_version AFTER INSERT ON leagues
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER leagues_update_site_version AFTER UPDATE ON leagues
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER leagues_delete_site_version AFTER DELETE ON leagues
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER league_seasons_insert_site_version AFTER INSERT ON league_seasons
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER league_seasons_update_site_version AFTER UPDATE ON league_seasons
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER league_seasons_delete_site_version AFTER DELETE ON league_seasons
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER players_insert_site_version AFTER INSERT ON players
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER players_update_site_version AFTER UPDATE ON players
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER players_delete_site_version AFTER DELETE ON players
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER roster_answers_insert_site_version AFTER INSERT ON roster_answers
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER roster_answers_update_site_version AFTER UPDATE ON roster_answers
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER roster_answers_delete_site_version AFTER DELETE ON roster_answers
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER rinks_insert_site_version AFTER INSERT ON rinks
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER rinks_update_site_version AFTER UPDATE ON rinks
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER rinks_delete_site_version AFTER DELETE ON rinks
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER opponents_insert_site_version AFTER INSERT ON opponents
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER opponents_update_site_version AFTER UPDATE ON opponents
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER opponents_delete_site_version AFTER DELETE ON opponents
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER games_insert_site_version AFTER INSERT ON games
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER games_update_site_version AFTER UPDATE ON games
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER games_delete_site_version AFTER DELETE ON games
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER goals_insert_site_version AFTER INSERT ON goals
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER goals_update_site_version AFTER UPDATE ON goals
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER goals_delete_site_version AFTER DELETE ON goals
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER penalties_insert_site_version AFTER INSERT ON penalties
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER penalties_update_site_version AFTER UPDATE ON penalties
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER penalties_delete_site_version AFTER DELETE ON penalties
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER game_players_insert_site_version AFTER INSERT ON game_players
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER game_players_update_site_version AFTER UPDATE ON game_players
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

CREATE TRIGGER game_players_delete_site_version AFTER DELETE ON game_players
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;

