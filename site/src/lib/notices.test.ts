import { describe, expect, it } from "vitest";
import { activeNotices, parseFeed, parseRecapTitle, parseShortTitle, sameTeam, type NoticeGame } from "./notices";

const games: NoticeGame[] = [
  { id: 160, startsAt: "2026-11-08 18:45", headline: "Ice Pak at Night Owls", recapUrl: "https://youtu.be/a", recapPostedAt: "2026-11-12 19:54" },
  { id: 161, startsAt: "2026-11-15 18:45", headline: "Ice Pak vs Air Pirates", recapUrl: "https://youtu.be/b", recapPostedAt: "2026-11-20 11:12" },
  { id: 162, startsAt: "2026-11-22 20:15", headline: "Ice Pak vs Yetis", recapUrl: "", recapPostedAt: null },
];
const shorts = [
  { goalId: 1261, gameId: 160, scorer: "Stefan Wilson", postedAt: "2026-11-15 12:00" },
  { goalId: 1262, gameId: 160, scorer: "Ben Smith", postedAt: "2026-11-16 18:00" },
];
const none = { managerNotices: [], hidden: [], games, shorts };

describe("activeNotices", () => {
  it("shows the newest Recap until the next Game starts", () => {
    expect(activeNotices({ ...none, now: "2026-11-21 09:00" }).map((n) => n.key)).toEqual(["recap-161", "short-1262"]);
    expect(activeNotices({ ...none, now: "2026-11-22 20:15" })).toEqual([]);
  });

  it("shows the newest Short until the next Game starts", () => {
    // Nov 16: the Recap of Nov 8 is still on (the Nov 15 Game started, so it is off), the Short of Nov 16 is on.
    expect(activeNotices({ ...none, now: "2026-11-16 19:00" }).map((n) => n.key)).toEqual(["short-1262"]);
    // Nov 15 before the Game: the newest posted Short is the one of Nov 15 noon.
    expect(activeNotices({ ...none, now: "2026-11-15 13:00" }).map((n) => n.key)).toEqual(["recap-160", "short-1261"]);
  });

  it("puts a cancellation and a change first, and ends a Manager's Notice after its last day", () => {
    const managerNotices = [
      { id: 1, kind: "event" as const, text: "Party", linkText: "", linkUrl: "", endsOn: null, version: 1 },
      { id: 2, kind: "change" as const, text: "8:15 PM", linkText: "", linkUrl: "", endsOn: "2026-11-21", version: 2 },
    ];
    const now = "2026-11-21 09:00";
    expect(activeNotices({ ...none, managerNotices, now }).map((n) => n.key)).toEqual(["notice-2", "notice-1", "recap-161", "short-1262"]);
    expect(activeNotices({ ...none, managerNotices, now: "2026-11-22 09:00" }).map((n) => n.key)).toEqual(["notice-1", "recap-161", "short-1262"]);
  });

  it("leaves out an automatic Notice that a Manager removed early", () => {
    expect(activeNotices({ ...none, hidden: ["recap-161", "short-1262"], now: "2026-11-21 09:00" })).toEqual([]);
  });
});

describe("YouTube titles", () => {
  it("reads a Recap title with Ice Pak first or second", () => {
    expect(parseRecapTitle("Ice Pak 1, Air Pirates 2 | Game Recap | Nov 15, 2026")).toEqual({ opponent: "Air Pirates", date: "2026-11-15" });
    expect(parseRecapTitle("Night Owls 3, Ice Pak 4 | Game Recap | Nov 8, 2026")).toEqual({ opponent: "Night Owls", date: "2026-11-08" });
    expect(parseRecapTitle("Charlie Capps Opens the Scoring | Ice Pak vs Night Owls")).toBeNull();
  });

  it("reads the scorer and the opponent of a Short title", () => {
    const names = new Map([
      ["Ben Smith", 17],
      ["JD Mohr", 21],
      ["John David Mohr", 21],
    ]);
    expect(parseShortTitle("Ben Smith Puts Ice Pak Ahead | Ice Pak vs Night Owls", names)).toEqual({ playerId: 17, opponent: "Night Owls" });
    expect(parseShortTitle("JD Mohr Makes It 3-0 | Ice Pak vs Blue Devils", names)).toEqual({ playerId: 21, opponent: "Blue Devils" });
    expect(parseShortTitle("Someone Else Scores | Ice Pak vs Wild", names)).toBeNull();
  });

  it("matches team names that differ only by 'The' or a plural", () => {
    expect(sameTeam("The Yetis", "Yetis")).toBe(true);
    expect(sameTeam("Buzz Light Beers", "Buzz Light Beer")).toBe(true);
    expect(sameTeam("Wild", "Wolves")).toBe(false);
  });

  it("reads the entries of the feed and marks the Shorts", () => {
    const xml = `<feed><entry><yt:videoId>bKq</yt:videoId><title>Ice Pak 1, Air Pirates 2 | Game Recap | Nov 15, 2026</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=bKq"/><published>2026-11-20T18:12:00+00:00</published></entry>
      <entry><yt:videoId>wpO</yt:videoId><title>Ben Smith Puts Ice Pak Ahead | Ice Pak vs Night Owls</title>
      <link rel="alternate" href="https://www.youtube.com/shorts/wpO"/><published>2026-11-17T01:00:00+00:00</published></entry></feed>`;
    expect(parseFeed(xml).map((v) => [v.id, v.isShort])).toEqual([
      ["bKq", false],
      ["wpO", true],
    ]);
  });
});
