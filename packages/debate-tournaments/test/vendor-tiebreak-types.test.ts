/**
 * tiebreakTypes protocol → ballot scoring flags, with stubbed repos + kysely chain.
 */
import { describe, expect, it, vi } from "vitest";

function chain(result: unknown) {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === "then") return undefined;
      if (prop === "executeTakeFirstOrThrow" || prop === "execute" || prop === "executeTakeFirst") {
        return async () => result;
      }
      return () => new Proxy({}, handler);
    },
  };
  return new Proxy({}, handler);
}

vi.mock("../vendor/tabroom-build/indexcards/api/data/database.js", () => ({
  db: { selectFrom: () => chain({
    roundId: 1,
    protocolType: "speaker_protocol",
    protocolId: "3",
    roundLeadership: null,
    wsdc: null,
    type: "debate",
    id: 5,
  }) },
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/roundRepo.js", () => ({
  getRound: vi.fn(async () => ({ id: 1, type: "highlow", name: "1", event: 5 })),
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/protocolRepo.js", () => ({
  getProtocol: async (_db: unknown, id: number) => ({
    id,
    Tiebreaks: [
      { count: "all", name: "winloss" },
      { count: "prelim", name: "points" },
      { count: "all", name: "ranks" },
      { count: "all", name: "entry_vote_one" },
      { count: "all", name: "student_rank" },
      { count: "all", name: "best_po" },
      { count: "final", name: "points" }, // skipped — round is prelim after remap
    ],
  }),
  getProtocols: async () => [
    {
      id: 2,
      Tiebreaks: [
        { count: "all", name: "ballots" },
        { count: "all", name: "refute" },
      ],
    },
  ],
}));

import { tiebreakTypes } from "../vendor/tabroom-build/indexcards/api/services/results/tiebreakTypes.js";

describe("tiebreakTypes", () => {
  it("throws when the round is missing", async () => {
    const { getRound } = await import("../vendor/tabroom-build/indexcards/api/repos/roundRepo.js");
    vi.mocked(getRound).mockResolvedValueOnce(undefined as never);
    await expect(tiebreakTypes({ roundId: 404 })).rejects.toThrow(/not found/i);
  });

  it("aggregates counted score tags from protocols", async () => {
    const counted = await tiebreakTypes({ roundId: 1 });
    expect(counted.winloss).toBe(true);
    expect(counted.point).toBe(true);
    expect(counted.rank).toBe(true);
    expect(counted.entryWinloss).toBe(true);
    expect(counted.entryRank).toBe(true);
    expect(counted.bestPO).toBe(true);
    expect(counted.tv).toBe(false);
  });

  it("uses a specified protocol id when provided", async () => {
    const counted = await tiebreakTypes({ roundId: 1, protocolId: 9 });
    expect(counted.winloss).toBe(true);
    expect(counted.rank).toBe(true);
  });
});
