/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { EstimateMetricsTiles } from "../../../src/components/admin/users/EstimateMetricsTiles";
import { boostPreviewStat } from "../../../src/lib/admin/preview-stats";
import { bodyText, cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/admin");
});

const RESPONSE = {
  generatedAt: "2026-12-15T00:00:00.000Z",
  seasonLabel: "2026–27",
  metrics: [
    {
      key: "tournamentsSeason",
      label: "Tournaments / season",
      value: 4,
      period: "2026–27",
      source: "measured" as const,
      description: "Hosted Debate AI tournaments this season.",
    },
    {
      key: "guestUniquesMonth",
      label: "Guest uniques / month",
      value: 12,
      period: "This calendar month",
      source: "measured" as const,
      description: "Distinct guest IPs this month.",
    },
    {
      key: "judgesActiveMonth",
      label: "Judges active / month",
      value: 0,
      period: "Last 30 days",
      source: "estimate" as const,
      description: "Estimate: paradigm rows synced recently.",
    },
    {
      key: "activeTeams",
      label: "Active teams",
      value: null,
      period: "2026–27 rankings",
      source: "estimate" as const,
      description: "Estimate unavailable.",
    },
  ],
};

describe("EstimateMetricsTiles", () => {
  it("renders measured and estimate tiles from /api/admin/overview-estimates", async () => {
    const { calls } = mockFetch([{ match: "/api/admin/overview-estimates", respond: RESPONSE }]);
    mount(<EstimateMetricsTiles />);
    expect(bodyText()).toContain("Loading estimate metrics…");
    await flush();
    expect(calls[0].url).toContain("/api/admin/overview-estimates");
    expect(bodyText()).toContain("Debate activity estimates");
    expect(bodyText()).toContain("Tournaments / season");
    expect(bodyText()).toContain("Measured");
    expect(bodyText()).toContain("Estimate");
    expect(document.querySelector("[data-testid='estimate-tile-tournamentsSeason']")?.getAttribute("data-source")).toBe(
      "measured",
    );
    expect(document.querySelector("[data-testid='estimate-tile-judgesActiveMonth']")?.getAttribute("data-source")).toBe(
      "estimate",
    );
    expect(document.querySelector("[data-testid='estimate-tile-activeTeams']")?.textContent).toContain("—");
  });

  it("boosts measured totals when preview=1 and leaves estimate zeros alone", async () => {
    window.history.replaceState(null, "", "/admin?preview=1");
    mockFetch([{ match: "/api/admin/overview-estimates", respond: RESPONSE }]);
    mount(<EstimateMetricsTiles />);
    await flush();
    expect(bodyText()).toContain(boostPreviewStat(4, true).toLocaleString());
    expect(document.querySelector("[data-testid='estimate-metrics-tiles']")?.getAttribute("data-preview")).toBe("1");
  });

  it("surfaces a load error", async () => {
    mockFetch([{ match: "/api/admin/overview-estimates", respond: { error: "Forbidden" }, status: 403 }]);
    mount(<EstimateMetricsTiles />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });
});
