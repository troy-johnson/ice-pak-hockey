import { describe, expect, it } from "vitest";
import { siteData, type GameRow, type GoalRow, type SnapshotRows } from "./site-snapshot";

function game(id: number, startsAt: string): GameRow {
  return {
    id,
    startsAt,
    leagueSeasonId: 1,
    leagueSeason: "MIC Summer '26",
    league: "MIC",
    gameType: "regular",
    opponentName: "Wolves",
    logo: null,
    color: null,
    color2: null,
    rink: null,
    side: "home",
    icePakScore: 2,
    opponentScore: 1,
    icePakShots: null,
    opponentShots: null,
    shootout: 0,
    headline: "",
    recapUrl: "",
    recapImage: "",
    recapPostedAt: null,
  };
}

let nextGoalId = 0;
function goal(gameId: number, period: number, scorerId: number | null, extra: Partial<GoalRow> = {}): GoalRow {
  nextGoalId += 1;
  return {
    id: nextGoalId,
    gameId,
    team: scorerId === null ? "opponent" : "ice-pak",
    period,
    clock: "",
    scorerId,
    assist1Id: null,
    assist2Id: null,
    videoUrl: "",
    videoIsShort: 0,
    videoPostedAt: null,
    ...extra,
  };
}

// The goals are in the order of the snapshot read: game_id, period, id.
const rows: SnapshotRows = {
  games: [game(1, "2026-07-28 23:00"), game(2, "2026-08-04 23:15")],
  goals: [
    goal(1, 1, 7, { assist1Id: 8, videoUrl: "https://youtu.be/a", videoIsShort: 1 }),
    goal(1, 2, null),
    goal(1, 3, 7, { assist1Id: 8, assist2Id: 9 }),
    goal(2, 1, 7),
  ],
  penalties: [
    { gameId: 1, team: "ice-pak", period: 2, clock: "4:00", playerId: 8, infraction: "Tripping", minutes: 2 },
    { gameId: 2, team: "opponent", period: 1, clock: "1:00", playerId: null, infraction: "Hooking", minutes: 2 },
  ],
  gamePlayers: [
    { gameId: 1, playerId: 7, isGoalie: 0 },
    { gameId: 1, playerId: 10, isGoalie: 1 },
  ],
  players: [{ id: 7, firstName: "Troy", lastName: "Johnson", position: null, number: 57 }],
  rosters: [{ leagueSeasonId: 1, playerId: 10, isGoalie: 1 }],
  leagueSeasons: [{ id: 1, name: "MIC Summer '26", league: "MIC", startsOn: "2026-07-28" }],
  jerseys: [
    { playerId: 7, kit: "third", number: 75 },
    { playerId: 7, kit: "home", number: 57 },
  ],
  notices: [],
  noticeHidden: [],
};

describe("siteData", () => {
  const site = siteData(rows);

  it("counts the goals, the videos, and the Shorts of each Game", () => {
    expect(site.games.map(({ goalCount, videoCount, shortCount }) => [goalCount, videoCount, shortCount])).toEqual([
      [3, 1, 1],
      [1, 0, 0],
    ]);
  });

  it("turns the 0 and 1 values into booleans", () => {
    expect(site.games[0].shootout).toBe(false);
    expect(site.stats.gamePlayers[1].isGoalie).toBe(true);
    expect(site.rosters[0].isGoalie).toBe(true);
  });

  it("gives the Jerseys of each Player in the Kit order", () => {
    expect(site.jerseys.get(7)).toEqual([
      { kit: "home", number: 57 },
      { kit: "third", number: 75 },
    ]);
    expect(site.jerseys.has(10)).toBe(false);
  });

  it("gives the Box Score of one Game", () => {
    const box = site.boxScore(1);
    expect(box.goals.map((each) => [each.period, each.scorerId, each.assistIds])).toEqual([
      [1, 7, [8]],
      [2, null, []],
      [3, 7, [8, 9]],
    ]);
    expect(box.penalties).toEqual([{ team: "ice-pak", period: 2, clock: "4:00", playerId: 8, infraction: "Tripping", minutes: 2 }]);
    expect(box.players).toEqual([7, 10]);
  });

  it("gives the goals of a Player, newest first", () => {
    expect(site.playerGoals(7).map((each) => [each.gameId, each.period])).toEqual([
      [2, 1],
      [1, 3],
      [1, 1],
    ]);
    expect(site.playerGoals(7)[2].videoIsShort).toBe(true);
  });
});
