"""Imports the HHG Games into the site database: the goals, the penalties, the Game Players, the Recap, and the Shorts.

The sources are the HHG database and the youtube_upload.json file in each game folder on the NAS. Both are read-only.
The output has player data, so it goes to backups/, and git ignores it.

    python3 site/scripts/hhg_import.py > backups/hhg-import.sql
    npx wrangler d1 execute ice-pak --local --file ../backups/hhg-import.sql

The script matches each HHG game to a site Game by date and opponent. Check the matches on the local database first:
a Game or a Player with no match gives NULL, and the SQL then fails on a NOT NULL column.
The SQL can run again: it replaces the goals and penalties of each matched Game.

This reads HHG directly until HHG writes the planned HHG Game File. Troy selected this on 2026-11-18.
"""

import json
import re
import sqlite3
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HHG_DB = Path.home() / "hockey/hockey.db"
NAS = Path("/Volumes/Partition_1/Ext. Projects/Ice Pak")

# The HHG game bluedevils_01252025 is the Game of 2026-01-25 (docs/site-rebuild-decisions.md, "HHG dates").
DATE_FIXES = {"bluedevils_01252025": "2026-01-25"}
# HHG names that differ from the Player Bank.
NAME_FIXES = {"Johnny Holmes": "Jonny Holmes", "Robert Kramer": "Rob Kramer"}
# Short file names use the display name of HHG.
SHORT_NAME_FIXES = {"JD Mohr": "John David Mohr"}
# HHG Games whose goals and penalties were corrected on the site from the paper Scoresheet. Troy checked them on
# 2026-11-20: Jan 4, 2026 (HHG has a crossed-out Buzz Light Beer goal) and Jan 25, 2026 (HHG has John Pereira for Quinn
# Pereira, and few assists). The import leaves their goals and penalties as they are.
HAND_CORRECTED = {"buzzlightbeers_01042026", "bluedevils_01252025"}
# HHG team names that differ from the site opponents.
OPPONENT_FIXES = {"Buzz Light Beers": "Buzz Light Beer", "Yetis": "The Yetis"}


def quote(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def player_ref(name):
    if name is None:
        return "NULL"
    return f"(SELECT id FROM players WHERE first_name || ' ' || last_name = {quote(name)})"


def short_scorer(path):
    """The scorer name in a Short file name, for example 'Short_01_Charlie-Capps.mp4'."""
    match = re.search(r"_Short_\d+_(.+)\.mp4$", path)
    if not match:
        return None
    name = match.group(1).replace("-", " ")
    return SHORT_NAME_FIXES.get(name, name)


def clock_seconds(clock):
    match = re.match(r"(\d+):(\d+)", clock or "")
    return int(match.group(1)) * 60 + int(match.group(2)) if match else 0


def is_public(video_id):
    """YouTube's oEmbed answers 200 for a video that anyone can watch. The privacy in youtube_upload.json can be old."""
    url = f"https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v={video_id}"
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            return response.status == 200
    except urllib.error.HTTPError:
        return False


def videos(game_id):
    """The Recap URL and the public Shorts of a game, from youtube_upload.json."""
    path = NAS / game_id / "youtube_upload.json"
    if not path.exists():
        return None, []
    recap, shorts = None, []
    for name, video in json.loads(path.read_text())["videos"].items():
        if not is_public(video["id"]):
            print(f"warning: {game_id}: {name} is not public", file=sys.stderr)
            continue
        if video["kind"] == "recap":
            recap = f"https://www.youtube.com/watch?v={video['id']}"
        elif video["kind"] == "short":
            shorts.append({"url": f"https://www.youtube.com/shorts/{video['id']}", "scorer": short_scorer(name), "file": name})
    shorts.sort(key=lambda short: short["file"])
    return recap, shorts


def main():
    if not NAS.exists():
        sys.exit(f"The NAS is not mounted: {NAS}")
    db = sqlite3.connect(f"file:{HHG_DB}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    people = {}
    for row in db.execute("SELECT id, first_name, last_name FROM people"):
        name = f"{row['first_name']} {row['last_name']}".strip()
        people[row["id"]] = NAME_FIXES.get(name, name)
    teams = {row["id"]: OPPONENT_FIXES.get(row["name"], row["name"]) for row in db.execute("SELECT id, name FROM teams")}

    out = ["-- Written by site/scripts/hhg_import.py.", ""]
    matched_people = set()
    for game in db.execute("SELECT * FROM games ORDER BY date"):
        game_id = game["id"]
        day = DATE_FIXES.get(game_id, game["date"])
        sides = {row["team_id"]: row["side"] for row in db.execute("SELECT team_id, side FROM game_teams WHERE game_id = ?", (game_id,))}
        opponent_id = next(team for team in sides if team != "icepak")
        opponent = teams[opponent_id]
        side = sides.get("icepak")
        sheet = json.loads(game["sheet_data"] or "{}")
        game_ref = (
            "(SELECT games.id FROM games JOIN opponents ON opponents.id = games.opponent_id "
            f"WHERE substr(games.starts_at, 1, 10) = {quote(day)} AND opponents.name = {quote(opponent)})"
        )
        out.append(f"-- {game_id}: {day}, {opponent}")

        goals, penalties = [], []
        for event in db.execute("SELECT * FROM events WHERE game_id = ? ORDER BY period, ordinal", (game_id,)):
            team = "ice-pak" if event["team_id"] == "icepak" else "opponent"
            person = people.get(event["person_id"]) if team == "ice-pak" and event["person_id"] else None
            if person:
                matched_people.add((event["person_id"], person))
            if event["kind"] == "goal":
                assists = []
                if team == "ice-pak":
                    for assist in db.execute("SELECT person_id FROM event_assists WHERE event_id = ? ORDER BY ordinal", (event["id"],)):
                        name = people.get(assist["person_id"]) if assist["person_id"] else None
                        if name:
                            matched_people.add((assist["person_id"], name))
                        assists.append(name)
                goals.append({"team": team, "period": event["period"] or 1, "clock": event["clock"] or "", "scorer": person,
                              "assists": (assists + [None, None])[:2], "video": ""})
            else:
                # Too many players on the ice is a bench minor: the team gets it, not the Player who serves it.
                bench_minor = "too many" in (event["infraction"] or "").lower()
                penalties.append(
                    "INSERT INTO penalties (game_id, team, period, clock, player_id, infraction, minutes) VALUES "
                    f"({game_ref}, {quote(team)}, {event['period'] or 1}, {quote(event['clock'] or '')}, {player_ref(None if bench_minor else person)}, "
                    f"{quote((event['infraction'] or '').title())}, {event['minutes'] or 0});"
                )
        # Each Short goes to the next goal of its scorer, in game order.
        goals.sort(key=lambda goal: (goal["period"], -clock_seconds(goal["clock"])))
        recap, shorts = videos(game_id)
        for short in shorts:
            goal = next((g for g in goals if g["team"] == "ice-pak" and g["scorer"] == short["scorer"] and not g["video"]), None)
            if goal:
                goal["video"] = short["url"]
            else:
                print(f"warning: {game_id}: no goal for the Short {short['file']}", file=sys.stderr)

        if game_id in HAND_CORRECTED:
            # The site has the corrected Box Score of this Game: the import leaves its goals and penalties as they are.
            goals, penalties = [], []
        else:
            out.append(f"DELETE FROM goals WHERE game_id = {game_ref};")
            out.append(f"DELETE FROM penalties WHERE game_id = {game_ref};")
        for goal in goals:
            out.append(
                "INSERT INTO goals (game_id, team, period, clock, scorer_id, assist_1_id, assist_2_id, video_url, video_is_short) VALUES "
                f"({game_ref}, {quote(goal['team'])}, {goal['period']}, {quote(goal['clock'])}, {player_ref(goal['scorer'])}, "
                f"{player_ref(goal['assists'][0])}, {player_ref(goal['assists'][1])}, {quote(goal['video'])}, {1 if goal['video'] else 0});"
            )
        out.extend(penalties)

        # The Game Players. The goalie is the person in the goalkeeping of the sheet.
        goalies = {row.get("person_id") for row in sheet.get("goalkeeping", {}).get("icepak", [])}
        for row in db.execute("SELECT person_id FROM game_players WHERE game_id = ? AND team_id = 'icepak'", (game_id,)):
            name = people[row["person_id"]]
            matched_people.add((row["person_id"], name))
            out.append(
                "INSERT INTO game_players (game_id, player_id, is_goalie) VALUES "
                f"({game_ref}, {player_ref(name)}, {1 if row['person_id'] in goalies else 0}) "
                "ON CONFLICT (game_id, player_id) DO UPDATE SET is_goalie = excluded.is_goalie;"
            )

        # The score: BenchApp's score stays when the Game has one. Else the sheet, else the goals.
        final = sheet.get("final_score") or {}
        if side and final.get(side) is not None:
            ice_pak, other = final[side], final["away" if side == "home" else "home"]
        else:
            ice_pak = sum(g["team"] == "ice-pak" for g in goals)
            other = len(goals) - ice_pak
        shots = sheet.get("shots_on_goal") or {}
        sets = [f"hhg_game_id = {quote(game_id)}",
                f"ice_pak_score = coalesce(ice_pak_score, {ice_pak})",
                f"opponent_score = coalesce(opponent_score, {other})"]
        if side:
            sets.append(f"ice_pak_side = coalesce(ice_pak_side, {quote(side)})")
        if recap:
            sets.append(f"recap_url = {quote(recap)}")
        if side and shots.get("home") and shots.get("away"):
            sets.append(f"ice_pak_shots = {sum(shots[side])}")
            sets.append(f"opponent_shots = {sum(shots['away' if side == 'home' else 'home'])}")
        out.append(f"UPDATE games SET {', '.join(sets)} WHERE id = {game_ref};")
        out.append("")

    for person_id, name in sorted(matched_people):
        out.append(
            "INSERT INTO player_matches (source, source_id, source_name, player_id) VALUES "
            f"('hhg', {quote(str(person_id))}, {quote(name)}, {player_ref(name)}) "
            "ON CONFLICT (source, source_id) DO UPDATE SET source_name = excluded.source_name, player_id = excluded.player_id;"
        )
    print("\n".join(out))


if __name__ == "__main__":
    main()
