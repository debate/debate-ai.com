/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { UsageSummaryTiles } from "../../../src/components/admin/users/UsageSummaryTiles";
import { boostPreviewStat } from "../../../src/lib/admin/preview-stats";
import { bodyText, cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/admin");
});

const TOTALS = {
  users: 50,
  sessions: 12,
  activity: 99,
  videosWatched: 8,
  docs: 7,
  flows: 1,
  rounds: 3,
  wordCountRounds: 0,
  judgeDecisions: 1,
  speeches: 2,
  practiceRounds: 6,
  drills: 4,
};

describe("UsageSummaryTiles", () => {
  it("renders real totals from /api/admin/users", async () => {
    const { calls } = mockFetch([
      {
        match: "/api/admin/users?",
        respond: { users: [], page: 1, limit: 1, pageCount: 1, matchedUsers: 0, totals: TOTALS },
      },
    ]);
    mount(<UsageSummaryTiles />);
    expect(bodyText()).toContain("Loading usage totals…");
    await flush();
    expect(calls[0].url).toContain("/api/admin/users?");
    expect(bodyText()).toContain((50).toLocaleString());
    expect(bodyText()).toContain("Users");
    expect(bodyText()).toContain("Saved items");
    expect(document.querySelector("[data-testid='usage-summary-tiles']")?.getAttribute("data-preview")).toBeNull();
    expect(document.querySelector("[data-testid='usage-tile-users']")).not.toBeNull();
    expect(document.querySelector("[data-testid='usage-tile-activity'] svg")).not.toBeNull();
    expect(document.querySelector("[data-testid='usage-summary-tiles']")?.className).toContain("grid-cols-2");
  });

  it("boosts displayed totals when preview=1 without changing the request", async () => {
    window.history.replaceState(null, "", "/admin?preview=1");
    mockFetch([
      {
        match: "/api/admin/users?",
        respond: { users: [], page: 1, limit: 1, pageCount: 1, matchedUsers: 0, totals: TOTALS },
      },
    ]);
    mount(<UsageSummaryTiles />);
    await flush();
    expect(bodyText()).toContain(boostPreviewStat(50, true).toLocaleString());
    expect(bodyText()).toContain(boostPreviewStat(99, true).toLocaleString());
    expect(document.querySelector("[data-testid='usage-summary-tiles']")?.getAttribute("data-preview")).toBe("1");
  });

  it("surfaces a load error", async () => {
    mockFetch([{ match: "/api/admin/users?", respond: { error: "Forbidden" }, status: 403 }]);
    mount(<UsageSummaryTiles />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });
});
