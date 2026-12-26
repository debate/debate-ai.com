/**
 * @fileoverview Recent Tabroom cache: one admin batch caches a season's tournaments into SQL.
 * Against an in-memory D1 with a stubbed Tabroom API.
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
  getRecentCacheStatus,
  resetRecentTablesForTests,
  cacheRecentTournaments,
} from "../tabroom-recent-tournaments";

type Db = Parameters<typeof getRecentCacheStatus>[0];

function freshDb(): Db {
  resetRecentTablesForTests();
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

describe("cacheRecentTournaments", () => {
  it("lists and caches the current season's tournaments", async () => {
    const db = freshDb();
    // Stub Tabroom API: /rest/tourns?... returns tournaments for current season
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (input.includes("/rest/tourns?")) {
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
      if (input.endsWith("/rest/tourns/42/invite")) {
        return json({ id: 42, name: "Demo Invitational", Events: [] });
      }
      if (input.endsWith("/rest/tourns/42/rounds")) {
        return json([{ id: 101, type: "final", name: 1, label: "Finals", Event: { id: 7, abbr: "PF", name: "Public Forum", type: "debate" } }]);
      }
      if (input.endsWith("/rest/tourns/42/results")) {
        return json([{ id: 9, name: "Final Places", bracket: 0, published: 1, eventId: 7 }]);
      }
      return json({ detail: "unexpected" }, 500);
    }) as unknown as typeof fetch;

    const result = await cacheRecentTournaments(db, {
      fetchImpl,
      now: 1_700_000_000,
    });
    console.log(result);
    expect(result.action).toBe("cached");
    expect(result.totalTournaments).toBeGreaterThanOrEqual(4);
    expect(result.seasonResults[0].tournaments).toBe(1);
    expect(result.seasonResults[0].error).toBeNull();
    expect(getRecentCacheStatus(db)).then((status) =>
      status.tournamentsCached === 1 && status.done === false && status.lastError === null,
    );
  });

  it("returns error when no login and no fetch implementation", async () => {
    const db = freshDb();
    const result = await cacheRecentTournaments(db, { now: 1_700_000_000 });
    expect(result.action).toBe("error");
    expect(result.totalTournaments).toBe(0);
  });

  it("resets tables for tests", () => {
    resetRecentTablesForTests();
    const db = freshDb();
    expect(db.run(sql.raw("SELECT 1")).count()).toBe(0);
  });
});
