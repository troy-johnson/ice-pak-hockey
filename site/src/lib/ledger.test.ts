import { describe, expect, it } from "vitest";
import { balances, balanceTotals, playerFees, teamFund } from "./ledger";

const season = { id: 7, fees: { fullTime: 29167, partTime: 14584 } };

describe("playerFees", () => {
  it("charges full-time and part-time Players of a locked League Season", () => {
    const fees = playerFees(
      [
        { playerId: 1, leagueSeasonId: 7, answer: "full-time", isGoalie: false },
        { playerId: 2, leagueSeasonId: 7, answer: "part-time", isGoalie: false },
        { playerId: 3, leagueSeasonId: 7, answer: "full-time", isGoalie: true },
        { playerId: 4, leagueSeasonId: 7, answer: "sub-only", isGoalie: false },
        { playerId: 5, leagueSeasonId: 8, answer: "full-time", isGoalie: false },
      ],
      [season],
    );
    expect(fees).toEqual([
      { playerId: 1, leagueSeasonId: 7, amount: 29167 },
      { playerId: 2, leagueSeasonId: 7, amount: 14584 },
    ]);
  });
});

describe("balances", () => {
  const fees = [{ playerId: 1, leagueSeasonId: 7, amount: 29167 }];
  const entries = [
    { kind: "payment" as const, playerId: 1, leagueSeasonId: 7, amount: 14583 },
    { kind: "charge" as const, playerId: 1, leagueSeasonId: 8, amount: 4000 },
    { kind: "payment" as const, playerId: 2, leagueSeasonId: null, amount: 7500 },
    { kind: "expense" as const, playerId: null, leagueSeasonId: 7, amount: 1000 },
  ];

  it("adds fees and Charges and takes Payments", () => {
    const all = balances(fees, entries);
    expect(all.get(1)).toBe(29167 - 14583 + 4000);
    expect(all.get(2)).toBe(-7500);
  });

  it("limits the sum to one League Season", () => {
    expect(balances(fees, entries, 7).get(1)).toBe(14584);
  });

  it("totals what the Players owe and the credit", () => {
    expect(balanceTotals(balances(fees, entries))).toEqual({ owed: 18584, owing: 1, credit: 7500 });
  });
});

describe("teamFund", () => {
  it("adds Payments and Income and takes League Fees and Expenses", () => {
    expect(
      teamFund([
        { kind: "payment", amount: 29167 },
        { kind: "income", amount: 500 },
        { kind: "league-fee", amount: 175000 },
        { kind: "expense", amount: 2000 },
        { kind: "charge", amount: 4000 },
      ]),
    ).toBe(29167 + 500 - 175000 - 2000);
  });
});
