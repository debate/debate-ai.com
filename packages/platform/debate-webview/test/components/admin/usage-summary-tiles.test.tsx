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
  monthlyActiveUsers: 18,
  activity: 99,
  videosWatched: 8,
  docs: 7,
  flows: 1,
  rounds: 3,
  wordCountRounds: 0,
  judgeDecisions: 1,
  speeches: 2,
  practiceRoundsVsAi: 11,
  practiceRoundsVsHumans: 5,
  videoRebuttalRedos: 9,
  drills: 4,
};

describe("UsageSummaryTiles", () => {
  it("renders real totals from /api/admin/users without sessions and with the new metrics", async () => {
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
    expect(bodyText()).toContain("Monthly active");
    expect(bodyText()).toContain("Saved items");
    expect(bodyText()).toContain("Practice vs AI");
    expect(bodyText()).toContain("Practice vs humans");
    expect(bodyText()).toContain("Video rebuttal redos");
    expect(bodyText()).not.toContain("Sessions");
    expect(document.querySelector("[data-testid='usage-summary-tiles']")?.getAttribute("data-preview")).toBeNull();
    expect(document.querySelector("[data-testid='usage-tile-users']")).not.toBeNull();
    expect(document.querySelector("[data-testid='usage-tile-sessions']")).toBeNull();
    expect(document.querySelector("[data-testid='usage-tile-monthlyActiveUsers']")?.textContent).toContain("18");
    expect(document.querySelector("[data-testid='usage-tile-practiceRoundsVsAi']")?.textContent).toContain("11");
    expect(document.querySelector("[data-testid='usage-tile-practiceRoundsVsHumans']")?.textContent).toContain("5");
    expect(document.querySelector("[data-testid='usage-tile-videoRebuttalRedos']")?.textContent).toContain("9");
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
    expect(bodyText()).toContain(boostPreviewStat(18, true).toLocaleString());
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
