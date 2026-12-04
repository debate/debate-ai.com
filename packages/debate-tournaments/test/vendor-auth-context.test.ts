/**
 * Auth context loaders that grant perms on path params — stubbed repos only.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../vendor/tabroom-build/indexcards/api/repos/permissionRepo.js", () => ({
  default: {
    getPermissions: async (_db: unknown, q: Record<string, unknown>) => {
      if (q.chapter) {
        return [
          { chapter: q.chapter, tag: "chapter" },
          { chapter: q.chapter, tag: "prefs" },
        ];
      }
      return [
        { tourn: q.tourn, tag: "owner" },
        { tourn: q.tourn, category: 2, tag: "tabber" },
        { tourn: q.tourn, event: 5, tag: "tabber" },
      ];
    },
  },
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/eventRepo.js", () => ({
  default: {
    getEvents: async () => [{ id: 5, category: 2 }],
  },
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/judgeRepo.js", () => ({
  default: {
    getJudge: async (_db: unknown, id: number) =>
      id === 99 ? null : { id, person: 7, category: 2 },
  },
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/panelRepo.js", () => ({
  default: {
    getPanel: async (_db: unknown, id: number) => (id === 99 ? null : { id, round: 1 }),
  },
}));

vi.mock("../vendor/tabroom-build/indexcards/api/repos/categoryRepo.js", () => ({
  default: {
    getCategory: async () => ({ id: 2, tourn: 1 }),
  },
}));

import {
  loadTournAuthContext,
  loadChapterAuthContext,
  loadJudgeAuthContext,
  loadPanelAuthContext,
} from "../vendor/tabroom-build/indexcards/api/middleware/auth/authContext.js";

function mockRes() {
  return {
    statusCode: 0,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type() {
      return this;
    },
    json() {
      return this;
    },
  };
}

describe("auth context loaders", () => {
  it("loadTournAuthContext validates and grants tourn perms", async () => {
    const res = mockRes();
    let next = 0;
    await loadTournAuthContext({ actor: { type: "anonymous" } } as never, res as never, () => {
      next += 1;
    }, "x");
    expect(res.statusCode).toBe(400);

    await loadTournAuthContext({ actor: { type: "anonymous" } } as never, res as never, () => {
      next += 1;
    }, "1");
    expect(next).toBe(1);

    const granted: unknown[] = [];
    await loadTournAuthContext(
      {
        actor: {
          type: "person",
          Person: { id: 7 },
          grant: (p: unknown[]) => granted.push(...p),
        },
        db: {},
      } as never,
      res as never,
      () => {
        next += 1;
      },
      "1",
    );
    expect(granted.some((g: any) => g.scope === "tourn")).toBe(true);
    expect(granted.some((g: any) => g.scope === "event")).toBe(true);
    expect(next).toBe(2);
  });

  it("loadChapterAuthContext grants chapter roles", async () => {
    const res = mockRes();
    const granted: unknown[] = [];
    await loadChapterAuthContext(
      {
        actor: {
          type: "person",
          Person: { id: 7 },
          grant: (p: unknown[]) => granted.push(...p),
        },
        db: {},
      } as never,
      res as never,
      () => {},
      "3",
    );
    expect(granted).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ scope: "chapter", role: "chapterAdmin" }),
        expect.objectContaining({ scope: "chapter", role: "prefs" }),
      ]),
    );
  });

  it("loadJudgeAuthContext 404s missing judges and grants self", async () => {
    const res = mockRes();
    await loadJudgeAuthContext(
      { actor: { type: "person", Person: { id: 7 }, grant: () => {} }, db: {} } as never,
      res as never,
      () => {},
      "99",
    );
    expect(res.statusCode).toBe(404);

    const granted: unknown[] = [];
    let next = false;
    await loadJudgeAuthContext(
      {
        actor: {
          type: "person",
          Person: { id: 7 },
          grant: (p: unknown[]) => granted.push(...p),
        },
        db: {},
      } as never,
      res as never,
      () => {
        next = true;
      },
      "10",
    );
    expect(next).toBe(true);
    expect(granted.some((g: any) => g.role === "self" && g.scope === "judge")).toBe(true);
  });

  it("loadPanelAuthContext 404s missing panels", async () => {
    const res = mockRes();
    await loadPanelAuthContext(
      { actor: { type: "person", Person: { id: 7 }, grant: () => {} }, db: {} } as never,
      res as never,
      () => {},
      "99",
    );
    expect(res.statusCode).toBe(404);

    let next = false;
    await loadPanelAuthContext(
      { actor: { type: "anonymous" } } as never,
      res as never,
      () => {
        next = true;
      },
      "50",
    );
    expect(next).toBe(true);
  });
});
