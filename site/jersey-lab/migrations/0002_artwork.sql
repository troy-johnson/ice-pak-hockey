-- Artwork: a logo that a Manager uploaded to Jersey Lab, as one cleaned SVG.
-- Archive only: nothing is deleted, because Saved Designs can use it.
CREATE TABLE artworks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  art TEXT NOT NULL,
  box TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);
