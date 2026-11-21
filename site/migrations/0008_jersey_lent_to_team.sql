-- Jerseys: a Player can lend an owned Jersey to the team. The team uses it like a Sub Jersey, and the Player still owns it.
-- SQLite cannot change a CHECK, so the table is made again and the rows are copied.

CREATE TABLE jerseys_new (
  id INTEGER PRIMARY KEY,
  -- Null for a Sub Jersey: the team carries it to the games for a Sub or a Player who forgot a jersey.
  player_id INTEGER REFERENCES players (id),
  kit TEXT NOT NULL CHECK (kit IN ('home', 'away', 'third')),
  number INTEGER CHECK (number BETWEEN 0 AND 99),
  size TEXT NOT NULL DEFAULT '',
  -- paid: the Player owns it and paid. owes: the Player owns it and has not paid. loan: the team owns it, and
  -- the Player gives it back. lent: the Player owns it and lends it to the team. team: a Sub Jersey.
  status TEXT NOT NULL CHECK (status IN ('paid', 'owes', 'loan', 'lent', 'team')),
  CHECK ((player_id IS NULL) = (status = 'team'))
);

INSERT INTO jerseys_new (id, player_id, kit, number, size, status)
SELECT id, player_id, kit, number, size, status FROM jerseys;

DROP TABLE jerseys;
ALTER TABLE jerseys_new RENAME TO jerseys;

-- One jersey of each Kit for each Player.
CREATE UNIQUE INDEX jerseys_one_per_kit ON jerseys (player_id, kit) WHERE player_id IS NOT NULL;
CREATE INDEX jerseys_by_kit ON jerseys (kit, number);
