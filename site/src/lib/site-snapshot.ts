// The Site Snapshot: all the data of the public pages in one value, and the reads of the pages from it.
// site-data.ts reads it from D1 as one row. These functions do no I/O.

import { headline, type GameSummary, type GameType, type Opponent, type Side } from "./game-format";
import { activeNotices, type ManagerNoticeRow, type Notice } from "./notices";
import type { Position } from "./roster";
import type { StatData, Team } from "./stats";

export interface GameRow {
  id: number;
  startsAt: string;
  leagueSeasonId: number;
  leagueSeason: string;
  league: string;
  gameType: GameType;
  opponentName: string | null;
  logo: string | null;
  color: string | null;
  color2: string | null;
  rink: string | null;
  side: Side | null;
  icePakScore: number | null;
  opponentScore: number | null;
  icePakShots: number | null;
  opponentShots: number | null;
  shootout: number;
  headline: string;
  recapUrl: string;
  recapImage: string;
  /** When YouTube posted the Recap, in Utah time. */
  recapPostedAt: string | null;
}

/** A goal row, in the order of game_id, period, id. */
export interface GoalRow {
  id: number;
  gameId: number;
  team: Team;
  period: number;
  clock: string;
  scorerId: number | null;
  assist1Id: number | null;
  assist2Id: number | null;
  videoUrl: string;
  videoIsShort: number;
  /** When YouTube posted the Short, in Utah time. */
  videoPostedAt: string | null;
}

/** A penalty row, in the order of game_id, period, id. */
export interface PenaltyRow {
  gameId: number;
  team: Team;
  period: number;
  clock: string;
  playerId: number | null;
  infraction: string;
  minutes: number;
}

export interface PublicPlayer {
  id: number;
  firstName: string;
  lastName: string;
  position: Position | null;
  number: number | null;
}

export interface RosterEntry {
  leagueSeasonId: number;
  playerId: number;
  isGoalie: boolean;
}

/** One Jersey that a Player has: the Kit and the number. The status and the size are for the Managers only. */
export interface PublicJersey {
  kit: "home" | "away" | "third";
  number: number | null;
}

export interface PublicLeagueSeason {
  id: number;
  name: string;
  league: string;
  startsOn: string | null;
}

/** The rows of the snapshot, as D1 gives them. Change SNAPSHOT_FORMAT when this shape changes. */
export interface SnapshotRows {
  games: GameRow[];
  goals: GoalRow[];
  penalties: PenaltyRow[];
  gamePlayers: { gameId: number; playerId: number; isGoalie: number }[];
  players: PublicPlayer[];
  rosters: { leagueSeasonId: number; playerId: number; isGoalie: number }[];
  leagueSeasons: PublicLeagueSeason[];
  jerseys: ({ playerId: number } & PublicJersey)[];
  /** The Notices of the Managers, and the keys of the automatic Notices that a Manager removed early. */
  notices: ManagerNoticeRow[];
  noticeHidden: { key: string }[];
}

/** A stored snapshot with a different format is stale after a deploy. */
export const SNAPSHOT_FORMAT = 4;

export interface BoxGoal {
  team: Team;
  period: number;
  clock: string;
  scorerId: number | null;
  assistIds: number[];
  videoUrl: string;
  videoIsShort: boolean;
}

export interface BoxPenalty {
  team: Team;
  period: number;
  clock: string;
  playerId: number | null;
  infraction: string;
  minutes: number;
}

export interface PlayerGoal {
  gameId: number;
  period: number;
  clock: string;
  assistIds: number[];
  videoUrl: string;
  videoIsShort: boolean;
}

/** The public data of the site, made one time from the snapshot rows of a request. */
export interface SiteData {
  /** All Games, oldest first. */
  games: GameSummary[];
  /** The Box Scores and the Game Players of all Games, for the stats. */
  stats: StatData;
  /** Each Player by id. The public pages show the name, the position, and the number only. */
  players: Map<number, PublicPlayer>;
  /** The Rosters: the Players with a full-time or part-time Roster Answer. A Sub is not on the Roster. */
  rosters: RosterEntry[];
  /** The League Seasons, newest first. A League Season with no start date is a coming one. */
  leagueSeasons: PublicLeagueSeason[];
  /** The Jerseys of each Player, in the Kit order home, away, third. A Player with no Jersey is not in the map. */
  jerseys: Map<number, PublicJersey[]>;
  /** The Notices that show at a moment (Utah time), the most important first. */
  notices(now: string, override?: { managerNotices: ManagerNoticeRow[]; hidden: string[] }): Notice[];
  /** The automatic Notices at a moment, with the ones that a Manager removed early, for the Manager page. */
  autoNotices(now: string): (Notice & { hidden: boolean })[];
  boxScore(gameId: number): { goals: BoxGoal[]; penalties: BoxPenalty[]; players: number[] };
  /** The goals that a Player scored, newest first. */
  playerGoals(playerId: number): PlayerGoal[];
}

function assistIds(goal: GoalRow): number[] {
  return [goal.assist1Id, goal.assist2Id].filter((id): id is number => id !== null);
}

const KIT_ORDER = ["home", "away", "third"];

function jerseysByPlayer(rows: SnapshotRows["jerseys"]): Map<number, PublicJersey[]> {
  const result = new Map<number, PublicJersey[]>();
  const sorted = [...rows].sort((a, b) => KIT_ORDER.indexOf(a.kit) - KIT_ORDER.indexOf(b.kit));
  for (const { playerId, kit, number } of sorted) {
    if (!result.has(playerId)) result.set(playerId, []);
    result.get(playerId)!.push({ kit, number });
  }
  return result;
}

export function siteData(rows: SnapshotRows): SiteData {
  const counts = new Map<number, { goalCount: number; videoCount: number; shortCount: number }>();
  for (const goal of rows.goals) {
    const count = counts.get(goal.gameId) ?? { goalCount: 0, videoCount: 0, shortCount: 0 };
    count.goalCount += 1;
    if (goal.videoUrl !== "") count.videoCount += 1;
    if (goal.videoIsShort === 1) count.shortCount += 1;
    counts.set(goal.gameId, count);
  }
  const games: GameSummary[] = rows.games.map((row) => {
    const opponent: Opponent | null = row.opponentName
      ? { name: row.opponentName, logo: row.logo ?? "", color: row.color ?? "", color2: row.color2 ?? "" }
      : null;
    return {
      id: row.id,
      startsAt: row.startsAt,
      leagueSeasonId: row.leagueSeasonId,
      leagueSeason: row.leagueSeason,
      league: row.league,
      gameType: row.gameType,
      opponent,
      rink: row.rink,
      side: row.side,
      icePakScore: row.icePakScore,
      opponentScore: row.opponentScore,
      icePakShots: row.icePakShots,
      opponentShots: row.opponentShots,
      shootout: row.shootout === 1,
      headline: row.headline,
      recapUrl: row.recapUrl,
      recapImage: row.recapImage,
      ...(counts.get(row.id) ?? { goalCount: 0, videoCount: 0, shortCount: 0 }),
    };
  });
  const startsAt = new Map(games.map((game) => [game.id, game.startsAt]));

  return {
    games,
    stats: {
      games,
      goals: rows.goals.map(({ gameId, team, scorerId, assist1Id, assist2Id }) => ({ gameId, team, scorerId, assist1Id, assist2Id })),
      penalties: rows.penalties.map(({ gameId, team, playerId, minutes }) => ({ gameId, team, playerId, minutes })),
      gamePlayers: rows.gamePlayers.map((row) => ({ ...row, isGoalie: row.isGoalie === 1 })),
    },
    players: new Map(rows.players.map((player) => [player.id, player])),
    rosters: rows.rosters.map((row) => ({ ...row, isGoalie: row.isGoalie === 1 })),
    leagueSeasons: rows.leagueSeasons,
    jerseys: jerseysByPlayer(rows.jerseys),
    autoNotices(now) {
      const hidden = new Set(rows.noticeHidden.map((row) => row.key));
      return this.notices(now, { managerNotices: [], hidden: [] }).map((notice) => ({ ...notice, hidden: hidden.has(notice.key) }));
    },
    notices(now, override?: { managerNotices: ManagerNoticeRow[]; hidden: string[] }) {
      const players = new Map(rows.players.map((player) => [player.id, player]));
      const posted = new Map(rows.games.map((row) => [row.id, row.recapPostedAt]));
      return activeNotices({
        managerNotices: override?.managerNotices ?? rows.notices,
        hidden: override?.hidden ?? rows.noticeHidden.map((row) => row.key),
        games: games.map((game) => ({
          id: game.id,
          startsAt: game.startsAt,
          headline: headline(game),
          recapUrl: game.recapUrl,
          recapPostedAt: posted.get(game.id) ?? null,
        })),
        shorts: rows.goals.flatMap((goal) => {
          const player = goal.scorerId === null ? undefined : players.get(goal.scorerId);
          return goal.team === "ice-pak" && goal.videoIsShort === 1 && goal.videoPostedAt && player
            ? [{ goalId: goal.id, gameId: goal.gameId, scorer: `${player.firstName} ${player.lastName}`, postedAt: goal.videoPostedAt }]
            : [];
        }),
        now,
      });
    },
    boxScore(gameId) {
      return {
        goals: rows.goals
          .filter((goal) => goal.gameId === gameId)
          .map((goal) => ({
            team: goal.team,
            period: goal.period,
            clock: goal.clock,
            scorerId: goal.scorerId,
            assistIds: assistIds(goal),
            videoUrl: goal.videoUrl,
            videoIsShort: goal.videoIsShort === 1,
          })),
        penalties: rows.penalties
          .filter((penalty) => penalty.gameId === gameId)
          .map(({ gameId: _, ...penalty }) => penalty),
        players: rows.gamePlayers.filter((row) => row.gameId === gameId).map((row) => row.playerId),
      };
    },
    playerGoals(playerId) {
      // The goal rows are in game order, so the reverse of a stable sort by start time gives the newest first.
      return rows.goals
        .map((goal, index) => ({ goal, index }))
        .filter(({ goal }) => goal.team === "ice-pak" && goal.scorerId === playerId)
        .sort((a, b) => {
          const time = (startsAt.get(b.goal.gameId) ?? "").localeCompare(startsAt.get(a.goal.gameId) ?? "");
          return time !== 0 ? time : b.index - a.index;
        })
        .map(({ goal }) => ({
          gameId: goal.gameId,
          period: goal.period,
          clock: goal.clock,
          assistIds: assistIds(goal),
          videoUrl: goal.videoUrl,
          videoIsShort: goal.videoIsShort === 1,
        }));
    },
  };
}
