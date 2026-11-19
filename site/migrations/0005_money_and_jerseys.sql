-- The Fee Lock, the positions that a Player can play, the team ledger, and the Jerseys.
-- Money is in whole cents. Balances are in this database only, never in git.

-- The Fee Lock: the Player Fees of a League Season are final when a Manager locks them. Null means not locked.
ALTER TABLE league_seasons ADD COLUMN full_time_fee INTEGER;
ALTER TABLE league_seasons ADD COLUMN part_time_fee INTEGER;
ALTER TABLE league_seasons ADD COLUMN fee_locked_on TEXT;

-- Each position that a Player can play, as letters in order of preference: 'F', 'FD', 'DG'.
-- players.position stays the main position, the first letter.
ALTER TABLE players ADD COLUMN positions TEXT NOT NULL DEFAULT '';
UPDATE players SET positions = CASE position WHEN 'forward' THEN 'F' WHEN 'defense' THEN 'D' WHEN 'goalie' THEN 'G' ELSE '' END;

-- The team ledger. A Charge adds to what a Player owes. A Payment takes from it and adds to the Team Fund.
-- Income adds to the Team Fund. A League Fee or an Expense takes from the Team Fund.
CREATE TABLE ledger_entries (
  id INTEGER PRIMARY KEY,
  entry_date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('charge', 'payment', 'income', 'league-fee', 'expense')),
  -- The Player of a Charge or a Payment. Null for the other kinds.
  player_id INTEGER REFERENCES players (id),
  -- Who got or gave the money when it is not a Player, for example the rink.
  payee TEXT NOT NULL DEFAULT '',
  league_season_id INTEGER REFERENCES league_seasons (id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  CHECK ((kind IN ('charge', 'payment')) = (player_id IS NOT NULL))
);

CREATE INDEX ledger_by_player ON ledger_entries (player_id);
CREATE INDEX ledger_by_date ON ledger_entries (entry_date);

-- One jersey of one Kit for one Player. Each Kit has its own numbers.
CREATE TABLE jerseys (
  player_id INTEGER NOT NULL REFERENCES players (id),
  kit TEXT NOT NULL CHECK (kit IN ('home', 'away', 'third')),
  number INTEGER CHECK (number BETWEEN 0 AND 99),
  size TEXT NOT NULL DEFAULT '',
  -- paid: the Player owns it and paid. owes: the Player owns it and has not paid. loan: the team owns it.
  status TEXT NOT NULL CHECK (status IN ('paid', 'owes', 'loan')),
  PRIMARY KEY (player_id, kit)
) WITHOUT ROWID;

CREATE UNIQUE INDEX jerseys_number_per_kit ON jerseys (kit, number) WHERE number IS NOT NULL;
