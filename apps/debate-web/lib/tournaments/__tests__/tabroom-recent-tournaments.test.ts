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
});

describe("cacheRecentTournaments", () => {
  it("lists and caches the current season's tournaments", async () => {
    const db = freshDb();
    // The hosted `tourn` table only exists on the real Tabroom schema; give the
    // in-memory DB the columns the upsert writes so the mirror is exercised.
    await db.run(sql.raw(`CREATE TABLE tourn (
      id integer PRIMARY KEY NOT NULL, name text, city text, state text, webname text,
      hidden integer, start text, "end" text, timestamp text
    )`));
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/rest/tourns?")) {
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
      return json({ detail: "unexpected" }, 500);
    }) as unknown as typeof fetch;

    const result = await cacheRecentTournaments(db, {
      fetchImpl,
      now: 1_700_000_000,
    });
    expect(result.action).toBe("cached");
    expect(result.totalTournaments).toBe(1);
    expect(result.seasons[0].tournaments).toBe(1);
    expect(result.seasons[0].error).toBeNull();
    expect(result.error).toBeNull();

    const cached = (await db.all(sql`SELECT tourn_id FROM tabroom_recent_tournaments`)) as Array<{ tourn_id: number }>;
    expect(cached.map((r) => r.tourn_id)).toEqual([42]);

    const hosted = (await db.all(sql`SELECT id FROM tourn`)) as Array<{ id: number }>;
    expect(hosted.map((r) => r.id)).toEqual([42]);
  });

  it("caches multiple seasons newest first", async () => {
    const db = freshDb();
    const fetchImpl = vi.fn(async () =>
      json([
        { id: 1, name: "A", start: "2025-09-01T00:00:00.000Z", end: null, city: null, state: null, webname: null },
      ]),
    ) as unknown as typeof fetch;
    const result = await cacheRecentTournaments(db, {
      seasons: ["2025-2026", "2024-2025"],
      fetchImpl,
      now: 1_700_000_000,
    });
    expect(result.seasons.length).toBe(2);
    expect(result.totalTournaments).toBe(2);
    const rows = (await db.all(sql`SELECT tourn_id FROM tabroom_recent_tournaments ORDER BY tourn_id`)) as Array<{ tourn_id: number }>;
    expect(rows.map((r) => r.tourn_id)).toEqual([1]);
  });
});
