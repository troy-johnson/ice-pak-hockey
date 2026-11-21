// Notices on the public pages, and the reading of the YouTube feed that makes the automatic ones.
// A Manager adds a time change, a cancellation, or a team event. A Recap Notice and a Short Notice are automatic.

import { opponentKey } from "./calendar";

export const NOTICE_KINDS = ["cancel", "change", "event", "recap", "short"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
/** The kinds that a Manager adds. Recaps and Shorts come from YouTube. */
export const MANAGER_NOTICE_KINDS = ["change", "cancel", "event"] as const;
export type ManagerNoticeKind = (typeof MANAGER_NOTICE_KINDS)[number];

export const NOTICE_TAGS: Record<NoticeKind, string> = {
  cancel: "Cancelled",
  change: "Time change",
  event: "Team event",
  recap: "New Recap",
  short: "New Short",
};

/** A change or a cancellation is an alert: on a first visit it shows as a card. The others show as a toast. */
export function isAlert(kind: NoticeKind): boolean {
  return kind === "cancel" || kind === "change";
}

export interface Notice {
  /** The same Notice keeps its key. A visitor's seen, viewed, and closed state is kept by key and version. */
  key: string;
  version: number;
  kind: NoticeKind;
  text: string;
  linkText: string;
  linkUrl: string;
}

export interface ManagerNoticeRow {
  id: number;
  kind: ManagerNoticeKind;
  text: string;
  linkText: string;
  linkUrl: string;
  /** The last day, YYYY-MM-DD in Utah time, or null. */
  endsOn: string | null;
  version: number;
}

export interface NoticeGame {
  id: number;
  startsAt: string;
  headline: string;
  recapUrl: string;
  recapPostedAt: string | null;
}

export interface NoticeShort {
  goalId: number;
  gameId: number;
  scorer: string;
  postedAt: string;
}

/** True when a Game started after the moment and before now: an automatic Notice ends when the next Game starts. */
function gameStartedSince(games: NoticeGame[], since: string, now: string): boolean {
  return games.some((game) => game.startsAt > since && game.startsAt <= now);
}

/**
 * The Notices that show now, the most important first: cancel, change, event, recap, short. Inside a kind, the newest first.
 * - A Manager's Notice shows until its last day.
 * - The Recap Notice is for the newest Recap. It ends when the next Game starts (a newer Recap takes its place).
 * - The Short Notice is for the newest Short. It ends when the next Game starts or the next Short is posted.
 * - A Manager can remove an automatic Notice early: its key is in `hidden`.
 * All times are Utah time as "YYYY-MM-DD HH:MM".
 */
export function activeNotices(input: {
  managerNotices: ManagerNoticeRow[];
  hidden: string[];
  games: NoticeGame[];
  shorts: NoticeShort[];
  now: string;
}): Notice[] {
  const { now, games } = input;
  const today = now.slice(0, 10);
  const hidden = new Set(input.hidden);
  const list: (Notice & { order: number })[] = [];

  for (const row of input.managerNotices) {
    if (row.endsOn !== null && row.endsOn < today) continue;
    list.push({ key: `notice-${row.id}`, version: row.version, kind: row.kind, text: row.text, linkText: row.linkText, linkUrl: row.linkUrl, order: -row.id });
  }

  const recap = games
    .filter((game) => game.recapUrl !== "" && game.recapPostedAt !== null && game.recapPostedAt <= now)
    .sort((a, b) => (a.recapPostedAt! < b.recapPostedAt! ? 1 : -1))[0];
  if (recap && !gameStartedSince(games, recap.recapPostedAt!, now) && !hidden.has(`recap-${recap.id}`)) {
    list.push({
      key: `recap-${recap.id}`,
      version: 1,
      kind: "recap",
      text: `The Recap of ${recap.headline} is up.`,
      linkText: "Watch it",
      linkUrl: `/games/${recap.id}`,
      order: 0,
    });
  }

  const short = [...input.shorts].filter((each) => each.postedAt <= now).sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1))[0];
  if (short && !gameStartedSince(games, short.postedAt, now) && !hidden.has(`short-${short.goalId}`)) {
    const game = games.find((each) => each.id === short.gameId);
    list.push({
      key: `short-${short.goalId}`,
      version: 1,
      kind: "short",
      text: game ? `${short.scorer} scores · ${game.headline}` : `${short.scorer} scores`,
      linkText: "Watch it",
      linkUrl: `/games/${short.gameId}`,
      order: 0,
    });
  }

  return list
    .sort((a, b) => NOTICE_KINDS.indexOf(a.kind) - NOTICE_KINDS.indexOf(b.kind) || a.order - b.order)
    .map(({ order: _order, ...notice }) => notice);
}

// ---------------- YouTube ----------------

export interface FeedVideo {
  id: string;
  title: string;
  /** When YouTube published it, as an ISO time. */
  published: string;
  isShort: boolean;
}

function decode(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

/** The videos of a YouTube channel feed (videos.xml), newest first. The feed lists only the public videos. */
export function parseFeed(xml: string): FeedVideo[] {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry]) => {
    const id = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    const title = entry.match(/<title>([^<]*)<\/title>/)?.[1];
    const published = entry.match(/<published>([^<]+)<\/published>/)?.[1];
    const link = entry.match(/<link rel="alternate" href="([^"]+)"/)?.[1] ?? "";
    return id && title && published ? [{ id, title: decode(title), published, isShort: link.includes("/shorts/") }] : [];
  });
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A Recap title: "Ice Pak 1, Air Pirates 2 | Game Recap | Nov 15, 2026". Either team can come first. */
export function parseRecapTitle(title: string): { opponent: string; date: string } | null {
  const match = title.match(/^(.+?)\s+\d+,\s+(.+?)\s+\d+\s*\|\s*Game Recap\s*\|\s*([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s+(\d{4})\s*$/);
  if (!match) return null;
  const [, first, second, month, day, year] = match;
  const monthIndex = MONTHS.indexOf(month.toLowerCase());
  if (monthIndex < 0) return null;
  const opponent = sameTeam(first, "Ice Pak") ? second : sameTeam(second, "Ice Pak") ? first : null;
  if (!opponent) return null;
  return { opponent, date: `${year}-${String(monthIndex + 1).padStart(2, "0")}-${day.padStart(2, "0")}` };
}

/**
 * A Short title: "Ben Smith Puts Ice Pak Ahead | Ice Pak vs Night Owls". The scorer is the name at the start; `names`
 * maps each name the titles can use (a full name or a display name such as "JD Mohr") to a Player id.
 */
export function parseShortTitle(title: string, names: Map<string, number>): { playerId: number; opponent: string } | null {
  const [lead, game] = title.split("|").map((part) => part.trim());
  const opponent = game?.match(/^Ice Pak\s+(?:vs\.?|at)\s+(.+)$/i)?.[1];
  if (!lead || !opponent) return null;
  const name = [...names.keys()]
    .filter((each) => lead.toLowerCase().startsWith(`${each.toLowerCase()} `))
    .sort((a, b) => b.length - a.length)[0];
  return name ? { playerId: names.get(name)!, opponent } : null;
}

/** True when two team names are the same team: "The Yetis" and "Yetis", "Buzz Light Beers" and "Buzz Light Beer". */
export function sameTeam(a: string, b: string): boolean {
  const key = (name: string) => opponentKey(name).replace(/s$/, "");
  return key(a) === key(b);
}
