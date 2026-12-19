/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TabroomHistoricalScrapePanel } from "../../../src/components/admin/data/TabroomHistoricalScrapePanel";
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

const API = "/api/admin/tabroom-historical-scrape";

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
    season: "2026-2027",
    seasonsDone: 0,
    seasonsTotal: 17,
    tournamentsScraped: 0,
    tournamentsFailed: 0,
    pendingInSeason: 12,
    seasonStatus: "scraping",
    seasonTournamentCount: 12,
    lastRunAt: null,
    lastError: null,
    done: false,
    earliestSeason: "2010-2011",
    newestSeason: "2026-2027",
    ...overrides,
  };
}

describe("TabroomHistoricalScrapePanel", () => {
  it("disables Start scrape without a Tabroom session", async () => {
    mockFetch([{ method: "GET", match: API, respond: status({ credentialsConfigured: false }) }]);
    mount(<TabroomHistoricalScrapePanel />);
    await flush();
    expect(button("Start scrape").disabled).toBe(true);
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
          if (body.action === "batch" && posts.filter((p) => (p as { action?: string }).action === "batch").length === 1) {
            return {
              action: "listed",
              season: "2026-2027",
              tournId: null,
              tournamentName: null,
              listed: 12,
              payloadsSaved: 0,
              requests: 1,
              pendingInSeason: 12,
              seasonsDone: 0,
              done: false,
              error: null,
            };
          }
          if (body.action === "batch") {
            return {
              action: "finished",
              season: "2010-2011",
              tournId: null,
              tournamentName: null,
              listed: 0,
              payloadsSaved: 0,
              requests: 0,
              pendingInSeason: 0,
              seasonsDone: 17,
              done: true,
              error: null,
            };
          }
          return status({ done: true, season: null, seasonsDone: 17 });
        },
      },
      { method: "GET", match: API, respond: status({ done: true, season: null, seasonsDone: 17, tournamentsScraped: 100 }) },
    ]);
    mount(<TabroomHistoricalScrapePanel />);
    await flush();
    await clickAsync(button("Start scrape"));
    await flush(8);
    expect(bodyText()).toContain("Listed 12 tournaments");
    expect(bodyText()).toContain("Historical scrape complete");
    expect(posts.some((p) => (p as { action?: string }).action === "batch")).toBe(true);
  });

  it("reset clear posts clear: true", async () => {
    const posts: unknown[] = [];
    mockFetch([
      { method: "GET", match: API, respond: status() },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          posts.push(call.body ?? {});
          return status({ season: "2026-2027", tournamentsScraped: 0 });
        },
      },
    ]);
    mount(<TabroomHistoricalScrapePanel />);
    await flush();
    await clickAsync(button("Clear & restart"));
    await flush(4);
    expect(posts).toEqual([{ action: "reset", clear: true }]);
    expect(bodyText()).toContain("Cleared cache and reset");
  });
});
