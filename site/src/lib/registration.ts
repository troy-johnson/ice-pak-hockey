// Bond registration: reads a pasted Bond roster, and finds the Players who must still register.
import { plainDate } from "./game-format";
import { byPriority, type BoardPlayer } from "./roster";

export interface BondEntry {
  name: string;
  /** The date that the Player joined the Bond roster, as YYYY-MM-DD. */
  joinedOn: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const JOINED = /^(.*?)\s*Joined ([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})/;

/** Reads the text of the Bond roster page. A name is on the line of its "Joined" date, or on the line before it. */
export function parseBondRoster(pasted: string): BondEntry[] {
  const entries: BondEntry[] = [];
  let previous = "";
  for (const line of pasted.split(/\r?\n/).map((each) => each.trim())) {
    if (!line) continue;
    const match = JOINED.exec(line);
    if (match) {
      const name = match[1] || previous;
      const month = MONTHS.indexOf(match[2].toLowerCase()) + 1;
      if (name && month > 0) {
        entries.push({ name, joinedOn: `${match[4]}-${String(month).padStart(2, "0")}-${match[3].padStart(2, "0")}` });
      }
      previous = "";
    } else {
      previous = line;
    }
  }
  return entries;
}

/** A name with no accents, punctuation, spaces, or capitals, so that "O’Connor" and "O'Connor" are equal. */
const plainName = (name: string) =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/** Finds the Player of each Bond entry. A name that fits no Player, or more than one, goes to `unmatched`. */
export function matchBondRoster(entries: BondEntry[], players: Pick<BoardPlayer, "id" | "firstName" | "lastName">[]) {
  const matched: { playerId: number; joinedOn: string }[] = [];
  const unmatched: string[] = [];
  for (const entry of entries) {
    const found = players.filter((player) => plainName(player.firstName + player.lastName) === plainName(entry.name));
    if (found.length === 1) matched.push({ playerId: found[0].id, joinedOn: entry.joinedOn });
    else unmatched.push(entry.name);
  }
  return { matched, unmatched };
}

/** Each Player who is in, Subs too, must register. A Player who is out, or who gave no answer, does not. */
export function mustRegister(player: BoardPlayer): boolean {
  return player.answer !== null && player.answer !== "out";
}

export function notRegistered(players: BoardPlayer[], registered: ReadonlyMap<number, string>): BoardPlayer[] {
  return players.filter((player) => mustRegister(player) && !registered.has(player.id)).sort(byPriority);
}

/** A message for the BenchApp chat. The site sends nothing. */
export function registrationMessage(
  leagueSeasonName: string,
  missing: BoardPlayer[],
  inviteUrl: string,
  registerBy: string | null,
): string {
  if (missing.length === 0) return "";
  return [
    `Register in Bond for ${leagueSeasonName}${registerBy ? ` by ${plainDate(`${registerBy} 00:00`)}` : ""}.`,
    ...(inviteUrl ? [inviteUrl] : []),
    `Still waiting on: ${missing.map((player) => `${player.firstName} ${player.lastName}`).join(", ")}.`,
  ].join("\n");
}
