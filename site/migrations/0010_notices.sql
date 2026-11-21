-- Notices on the public pages.
-- A Manager adds a time change, a cancellation, or a team event. A Recap Notice and a Short Notice are automatic:
-- the site makes them from the Games, with the time that YouTube posted each video.

CREATE TABLE notices (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('change', 'cancel', 'event')),
  text TEXT NOT NULL,
  link_text TEXT NOT NULL DEFAULT '',
  link_url TEXT NOT NULL DEFAULT '',
  -- The last day that the Notice shows, in Utah time. Null: until a Manager removes it.
  ends_on TEXT,
  -- An edit with "Announce it again" adds 1, so each visitor sees the Notice as new again.
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- The automatic Notices that a Manager removed early, by key: 'recap-<game id>' or 'short-<goal id>'.
CREATE TABLE notice_hidden (
  key TEXT PRIMARY KEY
) WITHOUT ROWID;

-- When YouTube posted the Recap and each Short, in Utah time. The automatic Notices use these times.
ALTER TABLE games ADD COLUMN recap_posted_at TEXT;
ALTER TABLE goals ADD COLUMN video_posted_at TEXT;

CREATE TRIGGER notices_insert_site_version AFTER INSERT ON notices
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
CREATE TRIGGER notices_update_site_version AFTER UPDATE ON notices
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
CREATE TRIGGER notices_delete_site_version AFTER DELETE ON notices
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
CREATE TRIGGER notice_hidden_insert_site_version AFTER INSERT ON notice_hidden
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
CREATE TRIGGER notice_hidden_delete_site_version AFTER DELETE ON notice_hidden
BEGIN
  UPDATE site_version SET version = version + 1, changed = 1 WHERE id = 1 AND changed = 0;
END;
