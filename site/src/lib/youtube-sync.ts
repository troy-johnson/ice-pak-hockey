// Reads the YouTube feed of the team channel into the Games: the Recap link of each Game and the Short of each goal,
// with the time that YouTube posted each one. The automatic Recap and Short Notices use those times.
// The Cron Trigger in src/worker.ts runs it each hour, and a Manager can run it from the Notice page.
// It only fills an empty link. A link that a Manager or the HHG Import set stays as it is.

import { env } from "cloudflare:workers";
import { utahTime } from "./game-format";
import { parseFeed, parseRecapTitle, parseShortTitle, sameTeam, type FeedVideo } from "./notices";

/** The public feed of https://www.youtube.com/@icepakhockey. It lists the newest 15 public videos. */
const FEED_URL = "https://www.youtube.com/feeds/videos.xml?channel_id=UCYOqXl2R_evt_KKiCRloGlg";
const FETCH_TIMEOUT_MS = 10_000;
/** Names that the Short titles use in place of the Player Bank name. */
const TITLE_NAMES: Record<string, string> = { "JD Mohr": "John David Mohr" };

export interface YouTubeResult {
  recaps: number;
  shorts: number;
  times: number;
}

interface GameRow {
  id: number;
  startsAt: string;
  opponent: string | null;
  recapUrl: string;
  recapPostedAt: string | null;
}

interface GoalRow {
  id: number;
  gameId: number;
  scorerId: number | null;
  period: number;
  clock: string;
  videoUrl: string;
  videoPostedAt: string | null;
}

async function all<T>(sql: string): Promise<T[]> {
  const { results } = await env.DB.prepare(sql).all<T>();
  return results;
}

/** Seconds left on the period clock, so the goals of a period sort in the order they were scored. */
function secondsLeft(clock: string): number {
  const [minutes, seconds] = clock.split(":").map(Number);
  return Number.isFinite(minutes) && Number.isFinite(seconds) ? minutes * 60 + seconds : 0;
}

export async function syncYouTube(): Promise<YouTubeResult> {
  const response = await fetch(FEED_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The YouTube feed answered ${response.status}.`);
  return applyVideos(parseFeed(await response.text()));
}

async function applyVideos(videos: FeedVideo[]): Promise<YouTubeResult> {
  const [games, goals, players] = await Promise.all([
    all<GameRow>(
      `SELECT games.id, starts_at AS startsAt, opponents.name AS opponent, recap_url AS recapUrl, recap_posted_at AS recapPostedAt
       FROM games LEFT JOIN opponents ON opponents.id = games.opponent_id`,
    ),
    all<GoalRow>(
      `SELECT id, game_id AS gameId, scorer_id AS scorerId, period, clock, video_url AS videoUrl, video_posted_at AS videoPostedAt
       FROM goals WHERE team = 'ice-pak'`,
    ),
    all<{ id: number; name: string }>("SELECT id, first_name || ' ' || last_name AS name FROM players"),
  ]);
  const names = new Map(players.map((player) => [player.name, player.id]));
  for (const [title, name] of Object.entries(TITLE_NAMES)) if (names.has(name)) names.set(title, names.get(name)!);

  const statements: D1PreparedStatement[] = [];
  const result: YouTubeResult = { recaps: 0, shorts: 0, times: 0 };
  // Oldest first: the Shorts of a Game go out in the order of its goals.
  for (const video of [...videos].sort((a, b) => (a.published < b.published ? -1 : 1))) {
    const posted = utahTime(new Date(video.published));
    if (!video.isShort) {
      const known = games.find((game) => game.recapUrl.includes(video.id));
      if (known) {
        if (known.recapPostedAt === null) {
          statements.push(env.DB.prepare("UPDATE games SET recap_posted_at = ? WHERE id = ? AND recap_posted_at IS NULL").bind(posted, known.id));
          known.recapPostedAt = posted;
          result.times += 1;
        }
        continue;
      }
      const recap = parseRecapTitle(video.title);
      const game = recap && games.find((each) => each.startsAt.startsWith(recap.date) && each.opponent && sameTeam(each.opponent, recap.opponent));
      if (game && game.recapUrl === "") {
        const url = `https://www.youtube.com/watch?v=${video.id}`;
        statements.push(
          env.DB.prepare("UPDATE games SET recap_url = ?, recap_posted_at = ? WHERE id = ? AND recap_url = ''").bind(url, posted, game.id),
        );
        game.recapUrl = url;
        game.recapPostedAt = posted;
        result.recaps += 1;
      }
      continue;
    }

    const known = goals.find((goal) => goal.videoUrl.includes(video.id));
    if (known) {
      if (known.videoPostedAt === null) {
        statements.push(env.DB.prepare("UPDATE goals SET video_posted_at = ? WHERE id = ? AND video_posted_at IS NULL").bind(posted, known.id));
        known.videoPostedAt = posted;
        result.times += 1;
      }
      continue;
    }
    const short = parseShortTitle(video.title, names);
    if (!short) continue;
    // The Game: the newest Game against that opponent that started before the Short went out.
    const game = games
      .filter((each) => each.opponent && sameTeam(each.opponent, short.opponent) && each.startsAt <= posted)
      .sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1))[0];
    if (!game) continue;
    // The goal: the scorer's first goal of that Game with no video yet.
    const goal = goals
      .filter((each) => each.gameId === game.id && each.scorerId === short.playerId && each.videoUrl === "")
      .sort((a, b) => a.period - b.period || secondsLeft(b.clock) - secondsLeft(a.clock))[0];
    if (!goal) continue;
    const url = `https://www.youtube.com/shorts/${video.id}`;
    statements.push(
      env.DB.prepare("UPDATE goals SET video_url = ?, video_is_short = 1, video_posted_at = ? WHERE id = ? AND video_url = ''").bind(
        url,
        posted,
        goal.id,
      ),
    );
    goal.videoUrl = url;
    goal.videoPostedAt = posted;
    result.shorts += 1;
  }
  if (statements.length > 0) await env.DB.batch(statements);
  return result;
}
