-- The public Roster shows the Jerseys of each Player, so a change to a Jersey makes the Site Snapshot stale.
CREATE TRIGGER jerseys_insert_site_version AFTER INSERT ON jerseys
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
CREATE TRIGGER jerseys_update_site_version AFTER UPDATE ON jerseys
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
CREATE TRIGGER jerseys_delete_site_version AFTER DELETE ON jerseys
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
