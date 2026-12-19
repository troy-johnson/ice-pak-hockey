-- Saved designs: a design that a Manager saved in Jersey Lab, and each revision of it.
-- A design starts from a pack design (base) and keeps every editor setting of each revision.
-- Archive only: nothing is deleted.
CREATE TABLE designs (
  id TEXT PRIMARY KEY,
  kit TEXT NOT NULL,
  base TEXT NOT NULL,
  name TEXT NOT NULL,
  head_revision INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE revisions (
  design_id TEXT NOT NULL REFERENCES designs (id),
  number INTEGER NOT NULL,
  settings TEXT NOT NULL,
  player TEXT NOT NULL,
  jersey_number TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (design_id, number)
);

CREATE INDEX designs_by_update ON designs (updated_at);
