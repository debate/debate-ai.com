/**
 * GET /api/rankings/hs-archive: answers team, school, season and index
 * queries from D1. Empty tables return empty lists.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { RawHsArchiveTournament } from "@debate-ai/rankings/src/history/hs-tournament-archive";
import * as schema from "../../database/schema";
import { resetHsArchiveForTests, seedHsArchive } from "../hs-archive-store";

type Db = Awaited<ReturnType<typeof import("@/lib/database/context").getDBFromContext>>;

let db: Db | null = null;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => {
    if (!db) throw new Error("no D1 binding");
    return db;
  },
  getCloudflareContext: () => ({ env: {} }),
}));

const { GET } = await import("@/app/api/rankings/hs-archive/route");

const get = (query: string) => GET(new Request(`https://debate-ai.test/api/rankings/hs-archive${query}`));

const sample: RawHsArchiveTournament[] = [
  {
    y: 14,
    d: "v",
    n: "Chattahoochee Cougar Classic",
    p: [
      ["Westminster Schools CK", "Colesy Cotter & Alex Kong", 5, 343.8],
      ["Pace Academy LS", "Tanner Lewis & Clyde Shepherd", 5, 345.7],
    ],
    e: [["F", "Pace Academy LS", "Westminster CK 2-1 Smith, Jones"]],
    s: [["Alex Kong", 172.5]],
  },
];

afterEach(() => {
  db = null;
  resetHsArchiveForTests();
});

describe("GET /api/rankings/hs-archive", () => {
  it("answers each query from seeded D1", async () => {
    resetHsArchiveForTests();
    db = drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
    await seedHsArchive(db, sample);

    const index = await get("");
    expect(index.status).toBe(200);
    const body = (await index.json()) as { schools: unknown[]; seasons: number[] };
    expect(body.schools.length).toBeGreaterThan(0);
    expect(body.seasons[0]).toBe(2015);

    const team = (await (await get("?team=%40Westminster-Kong-Cotter")).json()) as { team: string; lines: unknown[] };
    expect(team.team).toBe("westminster-kong-cotter");
    expect(team.lines.length).toBeGreaterThan(0);

    const school = (await (await get("?school=westminster")).json()) as { lines: unknown[] };
    expect(school.lines.length).toBeGreaterThan(0);

    expect((await get("?season=abc")).status).toBe(400);
    expect((await get("?team=")).status).toBe(400);
  });

  it("returns empty lists when D1 has no archive rows", async () => {
    resetHsArchiveForTests();
    db = drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
    const index = await get("");
    expect(index.status).toBe(200);
    expect(await index.json()).toEqual({ schools: [], seasons: [] });
  });

  it("answers 503 without a database", async () => {
    const response = await get("?team=westminster-cotter-kong");
    expect(response.status).toBe(503);
  });
});
