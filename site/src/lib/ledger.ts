// The team ledger: Player Balances and the Team Fund. All money is in whole cents.
import { playerFee, type PlayerFees } from "./fees";
import { rosterStatus, type RosterAnswer } from "./roster";

export const LEDGER_KINDS = ["charge", "payment", "income", "league-fee", "expense"] as const;
export type LedgerKind = (typeof LEDGER_KINDS)[number];

export const LEDGER_KIND_LABELS: Record<LedgerKind, string> = {
  charge: "Charge",
  payment: "Payment",
  income: "Income",
  "league-fee": "League Fee",
  expense: "Expense",
};

export const PAYMENT_METHODS = ["Zelle", "Venmo", "Cash", "Check", "Other"] as const;

export interface LedgerEntry {
  id: number;
  entryDate: string;
  kind: LedgerKind;
  playerId: number | null;
  payee: string;
  leagueSeasonId: number | null;
  amount: number;
  method: string;
  note: string;
}

/** One Roster Answer in a League Season with a locked fee. */
export interface FeeAnswer {
  playerId: number;
  leagueSeasonId: number;
  answer: RosterAnswer;
  isGoalie: boolean;
}

export interface LockedSeason {
  id: number;
  fees: PlayerFees;
}

/** The Player Fee of each answer in a League Season with a locked fee. A goalie, a Sub, and an "out" pay $0. */
export function playerFees(answers: FeeAnswer[], seasons: LockedSeason[]): { playerId: number; leagueSeasonId: number; amount: number }[] {
  const locked = new Map(seasons.map((season) => [season.id, season.fees]));
  return answers.flatMap((answer) => {
    const fees = locked.get(answer.leagueSeasonId);
    const status = rosterStatus(answer.answer, answer.isGoalie);
    if (!fees || !status) return [];
    const amount = playerFee(status, fees);
    return amount > 0 ? [{ playerId: answer.playerId, leagueSeasonId: answer.leagueSeasonId, amount }] : [];
  });
}

/**
 * The Balance of each Player: Player Fees and Charges, less Payments. A positive Balance is what the Player owes.
 * A negative Balance is a credit for later fees. `season` limits the sum to one League Season.
 */
export function balances(
  fees: { playerId: number; leagueSeasonId: number; amount: number }[],
  entries: Pick<LedgerEntry, "kind" | "playerId" | "leagueSeasonId" | "amount">[],
  season?: number,
): Map<number, number> {
  const result = new Map<number, number>();
  const add = (playerId: number, amount: number) => result.set(playerId, (result.get(playerId) ?? 0) + amount);
  for (const fee of fees) {
    if (season === undefined || fee.leagueSeasonId === season) add(fee.playerId, fee.amount);
  }
  for (const entry of entries) {
    if (entry.playerId === null || (season !== undefined && entry.leagueSeasonId !== season)) continue;
    if (entry.kind === "charge") add(entry.playerId, entry.amount);
    if (entry.kind === "payment") add(entry.playerId, -entry.amount);
  }
  return result;
}

/** The money that a ledger entry adds to the Team Fund. A League Fee or an Expense gives a negative amount. */
export function fundChange(entry: Pick<LedgerEntry, "kind" | "amount">): number {
  if (entry.kind === "payment" || entry.kind === "income") return entry.amount;
  if (entry.kind === "league-fee" || entry.kind === "expense") return -entry.amount;
  return 0;
}

export function teamFund(entries: Pick<LedgerEntry, "kind" | "amount">[]): number {
  return entries.reduce((total, entry) => total + fundChange(entry), 0);
}

/** The totals of the Balances: what the Players owe, how many owe, and the credit of the Players who paid ahead. */
export function balanceTotals(all: Map<number, number>): { owed: number; owing: number; credit: number } {
  let owed = 0;
  let owing = 0;
  let credit = 0;
  for (const amount of all.values()) {
    if (amount > 0) {
      owed += amount;
      owing += 1;
    } else credit -= amount;
  }
  return { owed, owing, credit };
}
