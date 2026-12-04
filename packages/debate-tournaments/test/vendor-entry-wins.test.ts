/**
 * entryWins aggregation — including by-ballots mode — with a stubbed query chain.
 */
import { describe, expect, it, vi } from "vitest";

const rows = [
  {
    id: 1,
    code: "AffA",
    roundId: 10,
    roundType: "prelim",
    roundName: "1",
    panelBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 1,
    winlossExists: 1,
    winloss: 1,
    byBallots: "1",
  },
  {
    id: 1,
    code: "AffA",
    roundId: 10,
    roundType: "prelim",
    roundName: "1",
    panelBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 0,
    winlossExists: 1,
    winloss: 0,
    byBallots: "1",
  },
  {
    id: 2,
    code: "NegB",
    roundId: 11,
    roundType: "elim",
    roundName: "6",
    panelBye: 1,
    bye: 0,
    forfeit: 0,
    chair: 1,
    winlossExists: 0,
    winloss: null,
    byBallots: "0",
  },
  {
    id: 3,
    code: "AffC",
    roundId: 12,
    roundType: "prelim",
    roundName: "2",
    panelBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 1,
    winlossExists: 1,
    winloss: 1,
    byBallots: false,
  },
  {
    id: 3,
    code: "AffC",
    roundId: 12,
    roundType: "prelim",
    roundName: "2",
    panelBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 0,
    winlossExists: 1,
    winloss: 1,
    byBallots: false,
  },
  {
    id: 4,
    code: "NegD",
    roundId: 13,
    roundType: "prelim",
    roundName: "3",
    panelBye: 0,
    bye: 0,
    forfeit: 1,
    chair: 1,
    winlossExists: 0,
    winloss: null,
    byBallots: false,
  },
  {
    id: 5,
    code: "SplitE",
    roundId: 14,
    roundType: "prelim",
    roundName: "4",
    panelBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 1,
    winlossExists: 1,
    winloss: 1,
    byBallots: false,
  },
  {
    id: 5,
    code: "SplitE",
    roundId: 14,
    roundType: "prelim",
    roundName: "4",
    panelBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 0,
    winlossExists: 1,
    winloss: 0,
    byBallots: false,
  },
];

function chain(result: unknown) {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === "then") return undefined;
      if (prop === "execute") return async () => result;
      return () => new Proxy({}, handler);
    },
  };
  return new Proxy({}, handler);
}

vi.mock("../vendor/tabroom-build/indexcards/api/data/database.js", () => ({
  db: { selectFrom: () => chain(rows) },
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/roundRepo.js", () => ({
  default: {
    getRound: async (_db: unknown, id: number) =>
      id === 404 ? null : { id, name: "4", Event: { id: 5 } },
  },
}));

import { entryWins } from "../vendor/tabroom-build/indexcards/api/services/results/entryWins.js";

describe("entryWins", () => {
  it("rejects bad parameters and missing rounds", async () => {
    expect(await entryWins({} as never)).toEqual({
      error: "Improper parameters sent so I cannot find results for you.",
    });
    expect(await entryWins({ roundId: 404 } as never)).toEqual({ error: "No such round found" });
  });

  it("aggregates wins by ballots when any row opts in", async () => {
    const byEvent = (await entryWins({ eventId: 5, isCoach: true } as never)) as Record<string, any>;
    expect(byEvent["1"].ballotWins).toBeGreaterThan(0);
    expect(byEvent["1"].record).toMatch(/\d+-\d+/);
    expect(byEvent["2"].elim.wins).toBeGreaterThan(0);

    const byRound = (await entryWins({
      eventId: 5,
      roundId: 4,
      isEntry: true,
      includePresent: true,
    } as never)) as Record<string, any>;
    expect(byRound["3"].ballotWins).toBeGreaterThan(0);
    expect(byRound["5"].ballotWins).toBeGreaterThan(0);
  });
});
