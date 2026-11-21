"""Imports GameSheet box scores into the site database: the score, the shots, the goals, the penalties, and the Game Players.

The source is a JSON file of GameSheet `game-detail` records, read from the public game pages of gamesheetstats.com.
Troy told Claude to get them by a script on 2026-11-19 (docs/site-rebuild-decisions.md, "MIC 2026 from GameSheet").
The output has player data, so it goes to backups/, and git ignores it.

    python3 site/scripts/gamesheet_import.py backups/gamesheet/gamesheet-mic-2026.json > backups/gamesheet-import.sql
    npx wrangler d1 execute ice-pak --local --file ../backups/gamesheet-import.sql

The script matches each GameSheet game to a site Game by date and opponent. Check the matches on the local database first:
a Game or a Player with no match gives NULL, and the SQL then fails on a NOT NULL column.
The SQL can run again: it replaces the goals and penalties of each matched Game.

GameSheet is the Scoresheet of the league, so its final score replaces the BenchApp score.
A shootout goal is not a goal in the stats. The winner gets one goal in the final score, and the Game gets the shootout mark.
"""

import json
import sys

# GameSheet names that differ from the Player Bank.
# Troy confirmed on 2026-11-19 that "William Bywater" is Liam Bywater.
NAME_FIXES = {
    "Johnny Holmes": "Jonny Holmes",
    "Robert Kramer": "Rob Kramer",
    "Michael Thompson": "Mike Thompson",
    "Reid Jacobsen": "Reid Jacobson",
    "William Bywater": "Liam Bywater",
}
# A Player who played under another Player's name in one Game: the date, then the name on the Scoresheet and the
# Player who played. Troy confirmed on 2026-11-20 that Charlie Capps played as Matthew Williamson against the Night Owls.
# Troy confirmed on 2026-11-20 that Ari Rotell played as Liam Bywater against the Air Pirates.
GAME_NAME_FIXES = {
    "2026-11-08": {"Matthew Williamson": "Charlie Capps"},
    "2026-11-15": {"Liam Bywater": "Ari Rotell"},
}
# GameSheet team names that differ from the site opponents.
OPPONENT_FIXES = {}
# Penalty codes of the records that have no label. The names follow the most common names in the site database.
PENALTY_NAMES = {
    "CC": "Cross-checking",
    "DG": "Delay of game",
    "DQ": "Disqualification",
    "ELB": "Elbowing",
    "GM": "Game Misconduct",
    "HK": "Hooking",
    "HKG": "Hooking",
    "HO": "Holding",
    "HS": "High Sticking",
    "INT": "Interference",
    "MISC": "Misconduct",
    "MP": "Match Penalty",
    "RGH": "Roughing",
    "RO": "Roughing",
    "SL": "Slashing",
    "TMP": "Too many players",
    "TR": "Tripping",
    "USC": "Unsportsmanlike conduct",
    "USP": "Unsportsmanlike conduct",
}
ICE_PAK = "Ice Pak"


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


def person_name(person):
    """GameSheet writes names in capitals, for example 'CHRISTIAAN O'CONNOR'."""
    name = f"{person['firstName'].strip()} {person['lastName'].strip()}".title()
    return NAME_FIXES.get(name, name)


def period_number(period):
    """GameSheet periods are '1' to '3'. Each other value is overtime, which the site stores as 4."""
    return int(period) if str(period) in ("1", "2", "3") else 4


def clock(value):
    """'05:53' becomes '5:53'."""
    if not value:
        return ""
    minutes, _, seconds = value.partition(":")
    return f"{int(minutes)}:{seconds}"


def is_bench_minor(name):
    """Too many players on the ice is a bench minor. The site keeps it as a team penalty with no Player."""
    return "too many" in name.lower()


def infraction(penalty):
    label = penalty.get("label")
    if label:
        return label.removesuffix(" - Minor").removesuffix(" - Major")
    code = penalty["code"].split("-")[0]
    if code not in PENALTY_NAMES:
        print(f"warning: no name for the penalty code {penalty['code']}", file=sys.stderr)
    return PENALTY_NAMES.get(code, penalty["code"])


def game_sql(record):
    data = record["detail"]["data"]
    game, teams = data["game"], data["teams"]
    side = "home" if teams["home"]["title"] == ICE_PAK else "visitor"
    other = "visitor" if side == "home" else "home"
    if teams[side]["title"] != ICE_PAK:
        sys.exit(f"{game['id']}: Ice Pak is not in this game")
    day = game["scheduledStartTime"][:10]
    opponent = OPPONENT_FIXES.get(teams[other]["title"], teams[other]["title"])
    game_ref = (
        "(SELECT games.id FROM games JOIN opponents ON opponents.id = games.opponent_id "
        f"WHERE substr(games.starts_at, 1, 10) = {quote(day)} AND opponents.name = {quote(opponent)})"
    )

    lineup = data["lineups"][side]
    fixes = GAME_NAME_FIXES.get(day, {})
    names = {str(p["id"]): fixes.get(person_name(p), person_name(p)) for p in lineup["players"] + lineup["goalies"]}
    box = data["boxScore"]
    out = [f"-- GameSheet {game['id']}: {day}, {opponent}"]
    out.append(f"DELETE FROM goals WHERE game_id = {game_ref};")
    out.append(f"DELETE FROM penalties WHERE game_id = {game_ref};")

    for key, team in ((side, "ice-pak"), (other, "opponent")):
        for goal in box["goals"][key]:
            people = [names.get(str(goal[k])) if team == "ice-pak" and goal[k] else None for k in ("scorer", "assist1", "assist2")]
            out.append(
                "INSERT INTO goals (game_id, team, period, clock, scorer_id, assist_1_id, assist_2_id) VALUES "
                f"({game_ref}, {quote(team)}, {period_number(goal['period'])}, {quote(clock(goal['clockTime']))}, "
                f"{player_ref(people[0])}, {player_ref(people[1])}, {player_ref(people[2])});"
            )
        for penalty in box["penalties"][key]:
            detail = penalty["penalty"]
            person = None
            # A too-many-players penalty is a bench minor: the team gets it, not the Player who serves it.
            if team == "ice-pak" and penalty["penalized"]["type"] == "players" and not is_bench_minor(infraction(detail)):
                person = names.get(str(penalty["penalized"]["id"]))
            out.append(
                "INSERT INTO penalties (game_id, team, period, clock, player_id, infraction, minutes) VALUES "
                f"({game_ref}, {quote(team)}, {period_number(detail['period'])}, {quote(clock(detail['clockTime']))}, "
                f"{player_ref(person)}, {quote(infraction(detail))}, {float(detail['length'] or 0):g});"
            )

    # The Game Players stay the "In" list of BenchApp. Many GameSheet lineups list the full roster, so the lineup
    # does not show who came. The script adds each goalie and each Player with a goal, an assist, or a penalty.
    active = {str(p["id"]) for p in lineup["goalies"] if p.get("status") == "playing"}
    goalies = set(active)
    for goal in box["goals"][side]:
        active.update(str(goal[k]) for k in ("scorer", "assist1", "assist2") if goal[k])
    for penalty in box["penalties"][side]:
        if penalty["penalized"]["type"] == "players":
            active.add(str(penalty["penalized"]["id"]))
    for person_id in sorted(active):
        if person_id not in names:
            print(f"warning: {game['id']}: the Ice Pak person {person_id} is not in the lineup", file=sys.stderr)
            continue
        out.append(
            "INSERT INTO game_players (game_id, player_id, is_goalie) VALUES "
            f"({game_ref}, {player_ref(names[person_id])}, {1 if person_id in goalies else 0}) "
            "ON CONFLICT (game_id, player_id) DO UPDATE SET is_goalie = excluded.is_goalie;"
        )

    shots = data["shots"]
    sets = [
        f"ice_pak_side = {quote('home' if side == 'home' else 'away')}",
        f"ice_pak_score = {data['score'][side]['final']}",
        f"opponent_score = {data['score'][other]['final']}",
        f"shootout = {1 if game['hasShootout'] else 0}",
    ]
    if shots[side] and shots[other]:
        sets.append(f"ice_pak_shots = {sum(row['shots'] for row in shots[side])}")
        sets.append(f"opponent_shots = {sum(row['shots'] for row in shots[other])}")
    out.append(f"UPDATE games SET {', '.join(sets)} WHERE id = {game_ref};")
    out.append("")
    return out


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: gamesheet_import.py <game-detail JSON file>")
    with open(sys.argv[1]) as file:
        records = json.load(file)
    out = ["-- Written by site/scripts/gamesheet_import.py.", ""]
    for record in records:
        out.extend(game_sql(record))
    print("\n".join(out))


if __name__ == "__main__":
    main()
