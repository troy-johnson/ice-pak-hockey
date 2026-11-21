// The reads of the public pages. Each request reads the Site Snapshot, one row, in place of the tables.
// D1 counts each row that a query reads, so a page that read each table used about 5,600 rows.
// The snapshot is made again only after a change to a source table (migrations/0007_site_snapshot.sql).

import { env } from "cloudflare:workers";
import type { GameSummary } from "./game-format";
import { SNAPSHOT_FORMAT, siteData, type SiteData, type SnapshotRows } from "./site-snapshot";

export type { BoxGoal, BoxPenalty, PlayerGoal, PublicJersey, PublicLeagueSeason, PublicPlayer, RosterEntry } from "./site-snapshot";

/** The reads of the snapshot rows. A D1 batch is one transaction, so the version and the rows agree. */
const SOURCE_READS: Record<keyof SnapshotRows, string> = {
  games: `SELECT games.id, starts_at AS startsAt, league_season_id AS leagueSeasonId,
                 league_seasons.name AS leagueSeason, leagues.short_name AS league, game_type AS gameType,
                 opponents.name AS opponentName, opponents.logo, opponents.color, opponents.color_2 AS color2,
                 rinks.name AS rink, ice_pak_side AS side, ice_pak_score AS icePakScore,
                 opponent_score AS opponentScore, ice_pak_shots AS icePakShots,
                 opponent_shots AS opponentShots, shootout, headline, recap_url AS recapUrl,
                 recap_image AS recapImage, recap_posted_at AS recapPostedAt
          FROM games
          JOIN league_seasons ON league_seasons.id = league_season_id
          JOIN leagues ON leagues.id = league_seasons.league_id
          LEFT JOIN opponents ON opponents.id = opponent_id
          LEFT JOIN rinks ON rinks.id = rink_id
          ORDER BY starts_at, games.id`,
  goals: `SELECT id, game_id AS gameId, team, period, clock, scorer_id AS scorerId, assist_1_id AS assist1Id,
                 assist_2_id AS assist2Id, video_url AS videoUrl, video_is_short AS videoIsShort,
                 video_posted_at AS videoPostedAt
          FROM goals ORDER BY game_id, period, id`,
  penalties: `SELECT game_id AS gameId, team, period, clock, player_id AS playerId, infraction, minutes
              FROM penalties ORDER BY game_id, period, id`,
  gamePlayers: "SELECT game_id AS gameId, player_id AS playerId, is_goalie AS isGoalie FROM game_players",
  players: "SELECT id, first_name AS firstName, last_name AS lastName, position, number FROM players",
  rosters: `SELECT league_season_id AS leagueSeasonId, player_id AS playerId, is_goalie AS isGoalie
            FROM roster_answers WHERE answer IN ('full-time', 'part-time')`,
  leagueSeasons: `SELECT league_seasons.id, league_seasons.name, leagues.short_name AS league, starts_on AS startsOn
                  FROM league_seasons JOIN leagues ON leagues.id = league_id
                  ORDER BY starts_on IS NOT NULL, starts_on DESC, league_seasons.id DESC`,
  jerseys: "SELECT player_id AS playerId, kit, number FROM jerseys WHERE player_id IS NOT NULL",
  notices: `SELECT id, kind, text, link_text AS linkText, link_url AS linkUrl, ends_on AS endsOn, version
            FROM notices ORDER BY id`,
  noticeHidden: "SELECT key FROM notice_hidden",
};

interface StoredSnapshot {
  format: number;
  rows: SnapshotRows;
}

/** The snapshot rows: the stored row when its version is current, else new reads of the tables. */
async function snapshotRows(): Promise<SnapshotRows> {
  const stored = await env.DB.prepare(
    `SELECT site_snapshot.data FROM site_snapshot
     JOIN site_version ON site_version.id = 1 AND site_version.version = site_snapshot.version
     WHERE site_snapshot.id = 1`,
  ).first<{ data: string }>();
  if (stored) {
    const snapshot = JSON.parse(stored.data) as StoredSnapshot;
    if (snapshot.format === SNAPSHOT_FORMAT) return snapshot.rows;
  }

  // The reset of "changed" is in the same transaction as the reads. So the first change after the reads
  // adds 1 to the version again, and the write below then keeps the stale rows out.
  const keys = Object.keys(SOURCE_READS) as (keyof SnapshotRows)[];
  const [, versionResult, ...results] = await env.DB.batch([
    env.DB.prepare("UPDATE site_version SET changed = 0 WHERE id = 1 AND changed = 1"),
    env.DB.prepare("SELECT version FROM site_version WHERE id = 1"),
    ...keys.map((key) => env.DB.prepare(SOURCE_READS[key])),
  ]);
  const version = (versionResult.results[0] as { version: number }).version;
  const rows = Object.fromEntries(keys.map((key, index) => [key, results[index].results])) as unknown as SnapshotRows;

  // A change after the reads adds 1 to the version, so the WHERE keeps a stale snapshot out.
  const data = JSON.stringify({ format: SNAPSHOT_FORMAT, rows } satisfies StoredSnapshot);
  await env.DB.prepare(
    `INSERT INTO site_snapshot (id, version, data)
     SELECT 1, ?1, ?2 WHERE (SELECT version FROM site_version WHERE id = 1) = ?1
     ON CONFLICT (id) DO UPDATE SET version = excluded.version, data = excluded.data`,
  )
    .bind(version, data)
    .run();
  return rows;
}

/** The public data of the site, read one time for each request. */
export function siteOf(locals: App.Locals): Promise<SiteData> {
  locals.site ??= snapshotRows().then(siteData);
  // The middleware caches each page that read the Games.
  locals.games ??= locals.site.then((site) => site.games);
  return locals.site;
}

/** All Games, oldest first. */
export function gamesOf(locals: App.Locals): Promise<GameSummary[]> {
  siteOf(locals);
  return locals.games!;
}
