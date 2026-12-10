// Reads and writes of the Manager pages: the inline Player changes, the Fee Lock, the team ledger, and the Jerseys.
import { env } from "cloudflare:workers";
import { all, run } from "./db";
import type { FeeAnswer, LedgerEntry, LedgerKind, LockedSeason } from "./ledger";
import type { ManagerNoticeKind, ManagerNoticeRow } from "./notices";
import type { PriorityTier } from "./roster";

const LETTER_POSITIONS = { F: "forward", D: "defense", G: "goalie" } as const;

/** Sets the positions of a Player. The first letter is the main position. */
export function setPlayerPositions(id: number, positions: string): Promise<void> {
  const letters = [...new Set(positions.toUpperCase().replace(/[^FDG]/g, ""))].join("");
  const main = letters ? LETTER_POSITIONS[letters[0] as keyof typeof LETTER_POSITIONS] : null;
  return run("UPDATE players SET positions = ?, position = ? WHERE id = ?", letters, main, id);
}

export function setPlayerNumber(id: number, number: number | null): Promise<void> {
  return run("UPDATE players SET number = ? WHERE id = ?", number, id);
}

/** Moves a Player to the end of a Priority Tier. */
export function setPlayerTier(id: number, tier: PriorityTier | null): Promise<void> {
  return run(
    `UPDATE players SET priority_tier = ?1,
       priority_order = (SELECT COALESCE(MAX(priority_order), 0) + 1 FROM players WHERE priority_tier IS ?1)
     WHERE id = ?2`,
    tier,
    id,
  );
}

/** Sets the order of the Players in one Priority Tier, from the list of ids in the new order. */
export async function orderTier(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await env.DB.batch(ids.map((id, index) => env.DB.prepare("UPDATE players SET priority_order = ? WHERE id = ?").bind(index + 1, id)));
}

export function lockFee(seasonId: number, fullTime: number, partTime: number, today: string): Promise<void> {
  return run(
    "UPDATE league_seasons SET full_time_fee = ?, part_time_fee = ?, fee_locked_on = ? WHERE id = ?",
    fullTime,
    partTime,
    today,
    seasonId,
  );
}

export function unlockFee(seasonId: number): Promise<void> {
  return run("UPDATE league_seasons SET full_time_fee = NULL, part_time_fee = NULL, fee_locked_on = NULL WHERE id = ?", seasonId);
}

export async function lockedSeasons(): Promise<LockedSeason[]> {
  const rows = await all<{ id: number; fullTime: number; partTime: number }>(
    "SELECT id, full_time_fee AS fullTime, part_time_fee AS partTime FROM league_seasons WHERE full_time_fee IS NOT NULL",
  );
  return rows.map((row) => ({ id: row.id, fees: { fullTime: row.fullTime, partTime: row.partTime } }));
}

/** The Roster Answers of the League Seasons with a locked fee. */
export async function feeAnswers(): Promise<FeeAnswer[]> {
  const rows = await all<Omit<FeeAnswer, "isGoalie"> & { isGoalie: number }>(
    `SELECT player_id AS playerId, league_season_id AS leagueSeasonId, answer, is_goalie AS isGoalie
     FROM roster_answers JOIN league_seasons ON league_seasons.id = league_season_id
     WHERE full_time_fee IS NOT NULL`,
  );
  return rows.map((row) => ({ ...row, isGoalie: row.isGoalie === 1 }));
}

const LEDGER_COLUMNS = `id, entry_date AS entryDate, kind, player_id AS playerId, payee,
  league_season_id AS leagueSeasonId, amount, method, note`;

export function listLedger(): Promise<LedgerEntry[]> {
  return all(`SELECT ${LEDGER_COLUMNS} FROM ledger_entries ORDER BY entry_date DESC, id DESC`);
}

export type LedgerFields = Omit<LedgerEntry, "id">;

export function addLedgerEntry(fields: LedgerFields): Promise<void> {
  return run(
    `INSERT INTO ledger_entries (entry_date, kind, player_id, payee, league_season_id, amount, method, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    fields.entryDate,
    fields.kind,
    fields.playerId,
    fields.payee,
    fields.leagueSeasonId,
    fields.amount,
    fields.method,
    fields.note,
  );
}

export function updateLedgerEntry(id: number, fields: LedgerFields): Promise<void> {
  return run(
    `UPDATE ledger_entries SET entry_date = ?, kind = ?, player_id = ?, payee = ?, league_season_id = ?,
       amount = ?, method = ?, note = ? WHERE id = ?`,
    fields.entryDate,
    fields.kind,
    fields.playerId,
    fields.payee,
    fields.leagueSeasonId,
    fields.amount,
    fields.method,
    fields.note,
    id,
  );
}

export function deleteLedgerEntry(id: number): Promise<void> {
  return run("DELETE FROM ledger_entries WHERE id = ?", id);
}

export const KITS = ["home", "away", "third"] as const;
export type Kit = (typeof KITS)[number];
export const KIT_LABELS: Record<Kit, string> = { home: "Home", away: "Away", third: "Heritage" };
/** The statuses of a Player's jersey. A Sub Jersey has the status "team". */
export const JERSEY_STATUSES = ["paid", "owes", "lent", "loan"] as const;
export type JerseyStatus = (typeof JERSEY_STATUSES)[number] | "team";
export const JERSEY_STATUS_LABELS: Record<JerseyStatus, string> = {
  paid: "Owns · paid",
  owes: "Owns · owes",
  lent: "Owns · lent to team",
  loan: "On loan",
  team: "Sub Jersey",
};
export const JERSEY_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "Goalie"] as const;

export interface Jersey {
  id: number;
  /** Null for a Sub Jersey. */
  playerId: number | null;
  kit: Kit;
  number: number | null;
  size: string;
  status: JerseyStatus;
}

export function listJerseys(): Promise<Jersey[]> {
  return all("SELECT id, player_id AS playerId, kit, number, size, status FROM jerseys ORDER BY kit, number");
}

/** Adds a jersey, or changes the jersey with the id. A Player has one jersey of each Kit, so a new one replaces it. */
export async function saveJersey(jersey: Omit<Jersey, "id"> & { id: number | null }): Promise<void> {
  const status = jersey.playerId === null ? "team" : jersey.status === "team" ? "paid" : jersey.status;
  if (jersey.id) {
    await run(
      "UPDATE jerseys SET player_id = ?, kit = ?, number = ?, size = ?, status = ? WHERE id = ?",
      jersey.playerId,
      jersey.kit,
      jersey.number,
      jersey.size,
      status,
      jersey.id,
    );
    return;
  }
  if (jersey.playerId !== null) await run("DELETE FROM jerseys WHERE player_id = ? AND kit = ?", jersey.playerId, jersey.kit);
  await run(
    "INSERT INTO jerseys (player_id, kit, number, size, status) VALUES (?, ?, ?, ?, ?)",
    jersey.playerId,
    jersey.kit,
    jersey.number,
    jersey.size,
    status,
  );
}

export function deleteJersey(id: number): Promise<void> {
  return run("DELETE FROM jerseys WHERE id = ?", id);
}

export interface NoticeFields {
  kind: ManagerNoticeKind;
  text: string;
  linkText: string;
  linkUrl: string;
  endsOn: string | null;
}

/** The Notices of the Managers, newest first. */
export function listNotices(): Promise<ManagerNoticeRow[]> {
  return all(
    "SELECT id, kind, text, link_text AS linkText, link_url AS linkUrl, ends_on AS endsOn, version FROM notices ORDER BY id DESC",
  );
}

export function addNotice(notice: NoticeFields, now: string): Promise<void> {
  return run(
    "INSERT INTO notices (kind, text, link_text, link_url, ends_on, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    notice.kind,
    notice.text,
    notice.linkText,
    notice.linkUrl,
    notice.endsOn,
    now,
  );
}

/** Changes a Notice. With `again`, the new version shows it as new to every visitor. */
export function updateNotice(id: number, notice: NoticeFields, again: boolean): Promise<void> {
  return run(
    "UPDATE notices SET kind = ?, text = ?, link_text = ?, link_url = ?, ends_on = ?, version = version + ? WHERE id = ?",
    notice.kind,
    notice.text,
    notice.linkText,
    notice.linkUrl,
    notice.endsOn,
    again ? 1 : 0,
    id,
  );
}

export function deleteNotice(id: number): Promise<void> {
  return run("DELETE FROM notices WHERE id = ?", id);
}

/** Removes an automatic Notice early, or shows it again. */
export function hideAutoNotice(key: string, hide: boolean): Promise<void> {
  return hide
    ? run("INSERT INTO notice_hidden (key) VALUES (?) ON CONFLICT (key) DO NOTHING", key)
    : run("DELETE FROM notice_hidden WHERE key = ?", key);
}

export type { LedgerKind };


/** The date that each Player registered in Bond for one League Season, by Player id. */
export async function listBondRegistrations(seasonId: number): Promise<Map<number, string>> {
  const rows = await all<{ playerId: number; registeredOn: string }>(
    "SELECT player_id AS playerId, registered_on AS registeredOn FROM bond_registrations WHERE league_season_id = ?",
    seasonId,
  );
  return new Map(rows.map((row) => [row.playerId, row.registeredOn]));
}

export async function addBondRegistrations(seasonId: number, registrations: { playerId: number; joinedOn: string }[]): Promise<void> {
  if (registrations.length === 0) return;
  await env.DB.batch(
    registrations.map(({ playerId, joinedOn }) =>
      env.DB.prepare(
        `INSERT INTO bond_registrations (league_season_id, player_id, registered_on) VALUES (?, ?, ?)
         ON CONFLICT (league_season_id, player_id) DO UPDATE SET registered_on = excluded.registered_on`,
      ).bind(seasonId, playerId, joinedOn),
    ),
  );
}

export function removeBondRegistration(seasonId: number, playerId: number): Promise<void> {
  return run("DELETE FROM bond_registrations WHERE league_season_id = ? AND player_id = ?", seasonId, playerId);
}

export function setBondSettings(seasonId: number, inviteUrl: string, registerBy: string | null): Promise<void> {
  return run("UPDATE league_seasons SET bond_invite_url = ?, register_by = ? WHERE id = ?", inviteUrl, registerBy, seasonId);
}
