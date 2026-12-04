/**
 * Pure elim due-Aff helper from vendored Tabroom — used when pairing and
 * ballots lock sides after earlier meetings.
 */
import { describe, expect, it } from "vitest";
import { dueAff } from "../vendor/tabroom-build/indexcards/api/services/rounds/dueAff.js";

type Meeting = {
  panel: number;
  round: number | null;
  panelBye: number;
  entry: number | null;
  side: number;
  bye: number;
  forfeit: number;
};

const meet = (partial: Partial<Meeting> & Pick<Meeting, "panel" | "entry" | "side">): Meeting => ({
  round: 1,
  panelBye: 0,
  bye: 0,
  forfeit: 0,
  ...partial,
});

describe("dueAff", () => {
  it("returns null when the current round name is unknown", () => {
    expect(dueAff([meet({ panel: 1, entry: 10, side: 2 })], null)).toBeNull();
  });

  it("returns null when the entries never met as Neg unequally", () => {
    expect(dueAff([], 3)).toBeNull();
    expect(
      dueAff(
        [
          meet({ panel: 1, round: 1, entry: 10, side: 2 }),
          meet({ panel: 1, round: 1, entry: 20, side: 1 }),
          meet({ panel: 2, round: 2, entry: 20, side: 2 }),
          meet({ panel: 2, round: 2, entry: 10, side: 1 }),
        ],
        3,
      ),
    ).toBeNull();
  });

  it("picks the entry that was Neg more often in earlier rounds", () => {
    expect(
      dueAff(
        [
          meet({ panel: 1, round: 1, entry: 10, side: 2 }),
          meet({ panel: 1, round: 1, entry: 20, side: 1 }),
          meet({ panel: 2, round: 2, entry: 10, side: 2 }),
          meet({ panel: 2, round: 2, entry: 20, side: 1 }),
          meet({ panel: 3, round: 2, entry: 10, side: 2 }), // same panel / extra judge — ignored
        ],
        3,
      ),
    ).toBe(10);
  });

  it("ignores byes, forfeits, and meetings in the current or later round", () => {
    expect(
      dueAff(
        [
          meet({ panel: 1, round: 1, entry: 10, side: 2, bye: 1 }),
          meet({ panel: 1, round: 1, entry: 20, side: 1, bye: 1 }),
          meet({ panel: 2, round: 1, entry: 10, side: 2, forfeit: 1 }),
          meet({ panel: 3, round: 1, entry: 20, side: 2, panelBye: 1 }),
          meet({ panel: 4, round: 3, entry: 10, side: 2 }), // current round
          meet({ panel: 5, round: 1, entry: 20, side: 2 }),
          meet({ panel: 5, round: 1, entry: 10, side: 1 }),
        ],
        3,
      ),
    ).toBe(20);
  });
});
