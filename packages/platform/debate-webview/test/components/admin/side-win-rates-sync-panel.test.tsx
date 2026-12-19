/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { SideWinRatesSyncPanel } from "../../../src/components/admin/data/SideWinRatesSyncPanel";
import {
  bodyText,
  button,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  mockFetch,
  mount,
  type FetchCall,
} from "../../helpers/dom";

const API = "/api/admin/side-win-rates-sync";

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function status(overrides: Record<string, unknown> = {}) {
  return {
    credentialsConfigured: true,
    paused: false,
    status: "ready",
    params: {
      formats: ["pf", "ld", "policy", "college", "parli"],
      seasons: [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017],
      teamLimit: 100,
      useTabroom: true,
      useExtinction: true,
    },
    unitIndex: 0,
    unitsTotal: 50,
    unitsDone: 0,
    current: null,
    lastRunAt: null,
    lastError: null,
    lastMessage: null,
    startedAt: null,
    finishedAt: null,
    done: false,
    recentResults: [],
    ...overrides,
  };
}

describe("SideWinRatesSyncPanel", () => {
  it("disables Start without a Tabroom session when Tabroom source is on", async () => {
    mockFetch([{ method: "GET", match: API, respond: status({ credentialsConfigured: false }) }]);
    mount(<SideWinRatesSyncPanel />);
    await flush();
    expect(button("Start sync").disabled).toBe(true);
    expect(bodyText()).toContain("No Tabroom session");
  });

  it("runs batches until finished and shows progress", async () => {
    const posts: unknown[] = [];
    mockFetch([
      { method: "GET", match: API, respond: status() },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          const body = (call.body ?? {}) as { action?: string };
          posts.push(body);
          if (body.action === "configure") return status({ unitsTotal: 1, status: "ready" });
          if (body.action === "batch") {
            const batchCount = posts.filter((p) => (p as { action?: string }).action === "batch").length;
            if (batchCount === 1) {
              return {
                action: "listed",
                label: "College Policy 2023-24",
                message: "College Policy 2023-24: listed 1 tournaments",
                done: false,
                error: null,
                teamsWithRates: 0,
                unitsDone: 0,
                unitsTotal: 1,
              };
            }
            return {
              action: "finished",
              label: null,
              message: "All format×season units finished",
              done: true,
              error: null,
              teamsWithRates: 2,
              unitsDone: 1,
              unitsTotal: 1,
            };
          }
          return status();
        },
      },
    ]);
    mount(<SideWinRatesSyncPanel />);
    await flush();
    await clickAsync(button("Start sync"));
    await flush();
    expect(posts.some((p) => (p as { action?: string }).action === "configure")).toBe(true);
    expect(posts.filter((p) => (p as { action?: string }).action === "batch").length).toBeGreaterThanOrEqual(1);
    expect(bodyText()).toContain("listed 1 tournaments");
  });
});
