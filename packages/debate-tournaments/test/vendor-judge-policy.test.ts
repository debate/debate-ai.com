/**
 * requireJudgeOnPanel policy middleware.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../vendor/tabroom-build/indexcards/api/repos/ballotRepo.js", () => ({
  default: {
    getBallots: async (_db: unknown, q: { judge: number; panel: number }) =>
      q.judge === 10 && q.panel === 50 ? [{ id: 1 }] : [],
  },
}));

import { requireJudgeOnPanel } from "../vendor/tabroom-build/indexcards/api/policy/judgePolicy.js";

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

describe("requireJudgeOnPanel", () => {
  it("skips the check for anonymous actors", async () => {
    let next = false;
    await requireJudgeOnPanel(
      { actor: { type: "anonymous" }, params: { judgeId: "10", panelId: "50" }, db: {} } as never,
      mockRes() as never,
      () => {
        next = true;
      },
    );
    expect(next).toBe(true);
  });

  it("404s when the judge has no ballot on the panel", async () => {
    const res = mockRes();
    await requireJudgeOnPanel(
      { actor: { type: "person" }, params: { judgeId: "10", panelId: "99" }, db: {} } as never,
      res as never,
      () => {},
    );
    expect(res.statusCode).toBe(404);
  });

  it("continues when the judge is on the panel", async () => {
    let next = false;
    await requireJudgeOnPanel(
      { actor: { type: "person" }, params: { judgeId: "10", panelId: "50" }, db: {} } as never,
      mockRes() as never,
      () => {
        next = true;
      },
    );
    expect(next).toBe(true);
  });
});
