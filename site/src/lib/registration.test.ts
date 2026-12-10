import { describe, expect, it } from "vitest";
import { matchBondRoster, notRegistered, parseBondRoster, registrationMessage } from "./registration";
import type { BoardPlayer } from "./roster";

const player = (id: number, name: string, answer: BoardPlayer["answer"] = "full-time"): BoardPlayer => {
  const [firstName, ...rest] = name.split(" ");
  return { id, firstName, lastName: rest.join(" "), position: "forward", priorityTier: "core", priorityOrder: id, answer, isGoalie: false };
};

describe("parseBondRoster", () => {
  it("reads the text of the Bond roster page", () => {
    const pasted = "Ann Able\n\nJoined Dec 8, 2026\nPlayer\n\n\nBo O'Baker\n\nJoined Dec 12, 2026\nCaptain\n";
    expect(parseBondRoster(pasted)).toEqual([
      { name: "Ann Able", joinedOn: "2026-12-08" },
      { name: "Bo O'Baker", joinedOn: "2026-12-12" },
    ]);
  });

  it("reads a name on the same line as its date", () => {
    expect(parseBondRoster("Ann Able Joined Jan 2, 2027 Player")).toEqual([{ name: "Ann Able", joinedOn: "2027-01-02" }]);
  });

  it("gives nothing for other text", () => {
    expect(parseBondRoster("My teams\nRoster")).toEqual([]);
  });
});

describe("matchBondRoster", () => {
  it("ignores capitals, accents, and the style of the apostrophe", () => {
    const entries = [{ name: "BO O’Baker", joinedOn: "2026-12-12" }];
    expect(matchBondRoster(entries, [player(2, "Bo O'Baker")])).toEqual({ matched: [{ playerId: 2, joinedOn: "2026-12-12" }], unmatched: [] });
  });

  it("does not guess when a name fits no Player or two Players", () => {
    const entries = [
      { name: "Cy Cole", joinedOn: "2026-12-12" },
      { name: "Ann Able", joinedOn: "2026-12-12" },
    ];
    expect(matchBondRoster(entries, [player(1, "Ann Able"), player(2, "Ann Able")])).toEqual({ matched: [], unmatched: ["Cy Cole", "Ann Able"] });
  });
});

describe("notRegistered", () => {
  it("has each Player who is in, Subs too, and no Player who is out or gave no answer", () => {
    const players = [player(1, "Ann Able"), player(2, "Bo Baker", "sub-only"), player(3, "Cy Cole", "out"), player(4, "Di Dunn", null), player(5, "Ed East")];
    expect(notRegistered(players, new Map([[5, "2026-12-08"]])).map((each) => each.id)).toEqual([1, 2]);
  });
});

describe("registrationMessage", () => {
  it("has the date, the link, and the names", () => {
    expect(registrationMessage("MIC Winter '27", [player(1, "Ann Able"), player(2, "Bo Baker")], "https://example.com/join", "2026-12-15")).toBe(
      "Register in Bond for MIC Winter '27 by Dec 15, 2026.\nhttps://example.com/join\nStill waiting on: Ann Able, Bo Baker.",
    );
  });

  it("writes no message when each Player has registered", () => {
    expect(registrationMessage("MIC Winter '27", [], "", null)).toBe("");
  });
});
