/**
 * @fileoverview Historical Tabroom scrape: season helpers and one admin batch
 * against an in-memory DB with a stubbed Tabroom API.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/judge-paradigms/tabroom", () => ({
  siteTabroomCredentials: vi.fn(async () => ({ token: "test-token" })),
  tabroomFetch: vi.fn(() => fetch),
}));

import {
  currentSeasonLabel,
  EARLIEST_SEASON_END_YEAR,
  getHistoricalScrapeStatus,
  historicalSeasons,
  previousSeason,
  resetHistoricalScrape,
  resetHistoricalTablesForTests,
  runHistoricalScrapeBatch,
  setHistoricalScrapePaused,
} from "../tabroom-historical-scrape";

type Db = Parameters<typeof getHistoricalScrapeStatus>[0];

function freshDb(): Db {
  resetHistoricalTablesForTests();
  return drizzle(createClient({ url: ":memory:" })) as unknown as Db;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

describe("season helpers", () => {
  it("labels the current season from August boundaries", () => {
    expect(currentSeasonLabel(new Date("2026-07-31T12:00:00Z"))).toBe("2025-2026");
    expect(currentSeasonLabel(new Date("2026-08-01T00:00:00Z"))).toBe("2026-2027");
  });

  it("walks seasons newest-first down to the earliest end year", () => {
    expect(previousSeason("2011-2012")).toBe("2010-2011");
    expect(previousSeason("2010-2011")).toBeNull();
    expect(EARLIEST_SEASON_END_YEAR).toBe(2011);
    const seasons = historicalSeasons("2012-2013");
    expect(seasons).toEqual(["2012-2013", "2011-2012", "2010-2011"]);
  });
});

describe("runHistoricalScrapeBatch", () => {
  it("lists a season then scrapes a tournament's payloads into SQL", async () => {
    const db = freshDb();
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/tourns?") && url.includes("publishedResults")) {
        return json([
          {
            id: 42,
            name: "Demo Invitational",
            start: "2025-09-12T00:00:00.000Z",
            end: "2025-09-14T00:00:00.000Z",
            city: "Demo City",
            state: "CA",
            webname: "demo",
          },
        ]);
      }
      if (url.endsWith("/rest/tourns/42/invite")) {
        return json({ id: 42, name: "Demo Invitational", Events: [{ id: 7, abbr: "PF", name: "Public Forum", type: "debate" }] });
      }
      if (url.endsWith("/rest/tourns/42/rounds")) {
        return json([{ id: 101, type: "final", name: 1, label: "Finals", Event: { id: 7, abbr: "PF", name: "Public Forum", type: "debate" } }]);
      }
      if (url.endsWith("/rest/tourns/42/results")) {
        return json([{ id: 9, name: "Final Places", bracket: 0, published: 1, eventId: 7 }]);
      }
      if (url.endsWith("/rest/tourns/42/results/9")) {
        return json([{ id: 9, results: [{ rank: 1, entry: 1 }] }]);
      }
      if (url.includes("/pages/invite/42/PF/1/results")) {
        return json({ id: 101, name: 1, label: "Finals", Event: { id: 7, abbr: "PF" }, Sections: {} });
      }
      return json({ detail: "unexpected" }, 500);
    }) as unknown as typeof fetch;

    const listed = await runHistoricalScrapeBatch(db, {
      fetchImpl,
      requestDelayMs: 0,
      now: 1_700_000_000,
    });
    expect(listed.action).toBe("listed");
    expect(listed.listed).toBe(1);
    expect(listed.pendingInSeason).toBe(1);
    expect(listed.season).toBe(currentSeasonLabel());

    const scraped = await runHistoricalScrapeBatch(db, {
      fetchImpl,
      requestDelayMs: 0,
      maxRequests: 40,
      now: 1_700_000_100,
    });
    expect(scraped.action).toBe("scraped");
    expect(scraped.tournId).toBe(42);
    expect(scraped.payloadsSaved).toBeGreaterThanOrEqual(4);
    expect(scraped.pendingInSeason).toBe(0);

    const status = await getHistoricalScrapeStatus(db);
    expect(status.tournamentsScraped).toBe(1);
    expect(status.credentialsConfigured).toBe(true);

    const payloads = (await db.all(
      sql`SELECT kind, path_key FROM tabroom_historical_payloads ORDER BY kind, path_key`,
    )) as Array<{ kind: string; path_key: string }>;
    expect(payloads.map((p) => `${p.kind}:${p.path_key}`)).toEqual([
      "invite:",
      "result_set:9",
      "results_index:",
      "round_results:PF/1",
      "rounds:",
    ]);
  });

  it("advances to the previous season when the current one is empty", async () => {
    const db = freshDb();
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/tourns?")) return json([]);
      return json({ detail: "nope" }, 404);
    }) as unknown as typeof fetch;

    const newest = currentSeasonLabel();
    const batch = await runHistoricalScrapeBatch(db, { fetchImpl, requestDelayMs: 0, now: 1_700_000_000 });
    expect(batch.action).toBe("season_done");
    expect(batch.season).toBe(newest);
    expect(batch.listed).toBe(0);

    const status = await getHistoricalScrapeStatus(db);
    expect(status.season).toBe(previousSeason(newest));
    expect(status.seasonsDone).toBe(1);
  });

  it("refuses to run when paused, and resumes after unpause", async () => {
    const db = freshDb();
    await setHistoricalScrapePaused(db, true);
    const paused = await runHistoricalScrapeBatch(db, {
      fetchImpl: vi.fn() as unknown as typeof fetch,
      requestDelayMs: 0,
    });
    expect(paused.action).toBe("paused");

    await setHistoricalScrapePaused(db, false);
    const fetchImpl = vi.fn(async () => json([])) as unknown as typeof fetch;
    const next = await runHistoricalScrapeBatch(db, { fetchImpl, requestDelayMs: 0, now: 1_700_000_000 });
    expect(next.action).toBe("season_done");
  });

  it("reset with clear drops payloads and restarts at the newest season", async () => {
    const db = freshDb();
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/tourns?")) {
        return json([{ id: 1, name: "A", start: "2025-09-01T00:00:00.000Z", end: null, city: null, state: null, webname: null }]);
      }
      if (url.includes("/invite")) return json({ id: 1, Events: [] });
      if (url.includes("/rounds")) return json([]);
      if (url.includes("/results")) return json([]);
      return json({});
    }) as unknown as typeof fetch;

    await runHistoricalScrapeBatch(db, { fetchImpl, requestDelayMs: 0, now: 1 });
    await runHistoricalScrapeBatch(db, { fetchImpl, requestDelayMs: 0, now: 2 });
    expect((await getHistoricalScrapeStatus(db)).tournamentsScraped).toBe(1);

    await resetHistoricalScrape(db, { clearProgress: true });
    const status = await getHistoricalScrapeStatus(db);
    expect(status.season).toBe(currentSeasonLabel());
    expect(status.tournamentsScraped).toBe(0);
    expect(status.done).toBe(false);
  });
});
