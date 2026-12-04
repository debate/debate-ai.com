/**
 * buildTarget parent-chain coverage with stubbed repos.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../vendor/tabroom-build/indexcards/api/repos/categoryRepo.js", () => ({
  default: { getCategory: async (_db: unknown, id: number) => ({ id, tourn: 1 }) },
}));
vi.mock("../vendor/tabroom-build/indexcards/api/repos/eventRepo.js", () => ({
  default: { getEvent: async (_db: unknown, id: number) => ({ id, tourn: 1, category: 2 }) },
  getEvent: async (_db: unknown, id: number) => ({ id, tourn: 1, category: 2 }),
}));
vi.mock("../vendor/tabroom-build/indexcards/api/repos/judgeRepo.js", () => ({
  default: { getJudge: async (_db: unknown, id: number) => ({ id, category: 2 }) },
}));
vi.mock("../vendor/tabroom-build/indexcards/api/repos/panelRepo.js", () => ({
  default: { getPanel: async (_db: unknown, id: number) => ({ id, round: 9 }) },
}));
vi.mock("../vendor/tabroom-build/indexcards/api/repos/roundRepo.js", () => ({
  default: { getRound: async (_db: unknown, id: number) => ({ id, event: 5 }) },
  getRound: async (_db: unknown, id: number) => ({ id, event: 5 }),
}));
vi.mock("../vendor/tabroom-build/indexcards/api/repos/timeslotRepo.js", () => ({
  default: { getTimeslot: async (_db: unknown, id: number) => ({ id, tourn: 1 }) },
}));

import { buildTarget, resourceKey } from "../vendor/tabroom-build/indexcards/api/middleware/auth/buildTarget.js";

describe("buildTarget", () => {
  it("caches targets and builds the panel → round → event → tourn chain", async () => {
    const cache = new Map();
    const panel = await buildTarget({} as never, "panel", 50, cache);
    expect(panel).toMatchObject({
      id: 50,
      resource: "panel",
      roundId: 9,
      eventId: 5,
      categoryId: 2,
      tournId: 1,
    });
    expect(cache.has(resourceKey("panel", 50))).toBe(true);
    // Second call hits the cache
    expect(await buildTarget({} as never, "panel", 50, cache)).toBe(panel);
  });

  it("builds ballot targets from judge + panel parents", async () => {
    const cache = new Map();
    const ballot = await buildTarget({} as never, "ballot", { judgeId: 10, panelId: 50 }, cache);
    expect(ballot).toMatchObject({
      resource: "ballot",
      judgeId: 10,
      panelId: 50,
      roundId: 9,
      eventId: 5,
      tournId: 1,
    });
  });

  it("handles chapter / tourn / timeslot / judge and rejects bad ids", async () => {
    const cache = new Map();
    expect(await buildTarget({} as never, "chapter", 3, cache)).toEqual({ id: 3, resource: "chapter" });
    expect(await buildTarget({} as never, "tourn", 1, cache)).toEqual({ id: 1, resource: "tourn" });
    expect(await buildTarget({} as never, "timeslot", 8, cache)).toMatchObject({ tournId: 1 });
    expect(await buildTarget({} as never, "judge", 10, cache)).toMatchObject({ categoryId: 2, tournId: 1 });
    await expect(buildTarget({} as never, "ballot", 12, cache)).rejects.toThrow(/judgeId/);
    await expect(buildTarget({} as never, "panel", { a: 1 } as never, cache)).rejects.toThrow(/single id/);
    await expect(buildTarget({} as never, "widget", 1, cache)).rejects.toThrow(/Unknown resource/);
  });
});
