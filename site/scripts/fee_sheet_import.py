"""Moves the Payments and Player Fees of the Fee Sheet to the team ledger of the site.

Troy asked on 2026-11-19 for the Fee Sheet mirrored in the site: each League Season tab, with its credits and its debts.
The output has Balances, so it goes to backups/, and git ignores it.

    uv run --with openpyxl python site/scripts/fee_sheet_import.py ".orca/drops/Ice Pak Fee Tracker.xlsx" > backups/fee-sheet-import.sql
    npx wrangler d1 execute ice-pak --local --file ../backups/fee-sheet-import.sql

- Each League Season: the League Fee becomes a League Fee entry, which takes from the Team Fund.
- MIC Summer '26: the site Roster is the Fee Sheet Roster, so the script locks the fee with the site formula.
  Each "Total Paid" becomes one Opening Payment.
- MIC Winter '26 and County Summer '26: the site Rosters are not the Fee Sheet Rosters, and the County fees
  follow the games played. So each "Total Owed" becomes a Charge, and each "Total Paid" becomes an Opening Payment.
  Do not lock the fee of these League Seasons on the site: a lock adds the Player Fees a second time.

The Fee Sheet has no dates, so each entry gets the first day of its League Season.
The SQL can run again: it first deletes the entries that it made, by their note.
"""

import math
import sys

import openpyxl

NOTE = "From the Fee Sheet"
LOCKED_ON = "2026-11-19"

# tab, League Season name, entry date, lock the fee
TABS = [
    ("MIC Summer 26", "MIC Summer '26", "2026-07-28", True),
    ("County Summer 2026", "County Summer '26", "2026-05-04", False),
    ("MIC Winter 26", "MIC Winter '26", "2026-01-01", False),
]


def quote(value):
    return "'" + str(value).replace("'", "''") + "'"


def cents(value):
    return round((value or 0) * 100)


def season_ref(name):
    return f"(SELECT id FROM league_seasons WHERE name = {quote(name)})"


def player_ref(name):
    return f"(SELECT id FROM players WHERE first_name || ' ' || last_name = {quote(name)})"


def label_row(sheet, label):
    """The values of the first row whose column A starts with the label."""
    for row in sheet.iter_rows(values_only=True):
        if str(row[0] or "").strip().startswith(label):
            return row
    sys.exit(f"{sheet.title}: no row starts with {label!r}")


def rows(sheet):
    """Name, status, total owed, and total paid of each Player, from the rows under the "Player Name" header."""
    found = False
    for row in sheet.iter_rows(values_only=True):
        name = str(row[0] or "").strip()
        if name == "Player Name":
            found = True
        elif found:
            if name == "TOTALS":
                return
            if name:
                yield name, row[1], row[5], row[6]


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: fee_sheet_import.py <Fee Sheet .xlsx>")
    book = openpyxl.load_workbook(sys.argv[1], data_only=True)
    out = ["-- Written by site/scripts/fee_sheet_import.py.", f"DELETE FROM ledger_entries WHERE note LIKE {quote(NOTE + '%')};", ""]

    for tab, season, day, lock in TABS:
        sheet = book[tab]
        out.append(f"-- {season}")
        # The League Fee that the Managers paid to the League. It takes from the Team Fund.
        out.append(
            "INSERT INTO ledger_entries (entry_date, kind, payee, league_season_id, amount, note) "
            f"SELECT {quote(day)}, 'league-fee', leagues.name, league_seasons.id, {cents(label_row(sheet, 'Total League Fee')[1])}, "
            f"{quote(f'{NOTE}: {season} League Fee, paid by the Managers')} "
            f"FROM league_seasons JOIN leagues ON leagues.id = league_seasons.league_id WHERE league_seasons.name = {quote(season)};"
        )
        if lock:
            league_fee = cents(label_row(sheet, "Total League Fee")[1])
            full = sum(1 for _, status, _, _ in rows(sheet) if status == "Full")
            half = sum(1 for _, status, _, _ in rows(sheet) if status == "Half")
            # The formula of src/lib/fees.ts: proposePlayerFees.
            shares = 2 * max(12, full) + half
            out.append(
                f"UPDATE league_seasons SET full_time_fee = {math.ceil(2 * league_fee / shares)}, "
                f"part_time_fee = {math.ceil(league_fee / shares)}, fee_locked_on = {quote(LOCKED_ON)} "
                f"WHERE name = {quote(season)} AND league_fee = {league_fee};"
            )
        for name, status, owed, paid in rows(sheet):
            # The County fees have parts of a cent. A Fee Sheet Balance under 1 cent is $0.00 on the site,
            # so the Charge is then the Payment.
            difference = (owed or 0) - (paid or 0)
            charge = cents(paid) + (round(difference * 100) if abs(difference) >= 0.01 else 0)
            if not lock and charge > 0:
                out.append(
                    "INSERT INTO ledger_entries (entry_date, kind, player_id, league_season_id, amount, note) VALUES "
                    f"({quote(day)}, 'charge', {player_ref(name)}, {season_ref(season)}, {charge}, "
                    f"{quote(f'{NOTE}: {season} Player Fee ({status})')});"
                )
            if cents(paid) > 0:
                out.append(
                    "INSERT INTO ledger_entries (entry_date, kind, player_id, league_season_id, amount, method, note) VALUES "
                    f"({quote(day)}, 'payment', {player_ref(name)}, {season_ref(season)}, {cents(paid)}, 'Other', "
                    f"{quote(f'{NOTE}: Opening Payment, date unknown')});"
                )
        out.append("")
    print("\n".join(out))


if __name__ == "__main__":
    main()
