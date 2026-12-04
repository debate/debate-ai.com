/**
 * saveBallotFeedback closed / invalid early exits with stubbed panelRepo.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../vendor/tabroom-build/indexcards/api/repos/panelRepo.js", () => ({
  default: {
    getPanelTourn: async () => ({ id: 1, end: new Date("2020-01-01T00:00:00.000Z") }),
  },
}));

import { saveBallotFeedback } from "../vendor/tabroom-build/indexcards/api/services/ballots/saveBallot.js";

describe("saveBallotFeedback", () => {
  it("returns closed when the tournament has ended", async () => {
    const result = await saveBallotFeedback(
      {} as never,
      { judge: 10, panel: 50, now: new Date("2030-01-01") },
      { rfd: "<p>too late</p>", Entries: [] },
    );
    expect(result).toEqual({ result: "closed" });
  });
});
