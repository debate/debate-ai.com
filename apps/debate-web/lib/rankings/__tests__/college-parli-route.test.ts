/**
 * @fileoverview College Parli ranking routes seed D1 from h2h SQL or the
 * derived rankings snapshot when empty, then serve season and all-time lists.
 */
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { resetCollegeParliSeedEnsureForTests } from "../college-parli-seed";
import { resetRankingsCatalogTablesForTests } from "../rankings-catalog-store";
import { libsqlD1Binding } from "./libsql-d1-binding";

const state = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => state.db,
  getCorpusDBFromContext: async () => state.db,
  getCloudflareContext: () => null,
}));
vi.spyOn(console, "error").mockImplementation(() => {});

const { GET: getSeason } = await import("@/app/api/rankings/college-parli/route");
const { GET: getAllTime } = await import("@/app/api/rankings/college-parli/all-time/route");
const { NextRequest } = await import("next/server");

beforeEach(() => {
  resetRankingsCatalogTablesForTests();
  resetCollegeParliSeedEnsureForTests();
  state.db = drizzle(libsqlD1Binding() as unknown as Parameters<typeof drizzle>[0], { schema });
});

describe("GET /api/rankings/college-parli", () => {
  it("seeds from the snapshot and returns the newest season", async () => {
    const res = await getSeason(new NextRequest("http://localhost/api/rankings/college-parli"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { seasons: string[]; rankings: { season: string; teams: unknown[]; schools: unknown[] } };
    expect(body.seasons[0]).toBe("2026-2027");
    expect(body.rankings.season).toBe("2026-2027");
    expect(body.rankings.teams.length).toBeGreaterThan(0);
    expect(body.rankings.schools.length).toBeGreaterThan(0);
  });

  it("returns a named past season", async () => {
    const res = await getSeason(new NextRequest("http://localhost/api/rankings/college-parli?season=2024-2025"));
    const body = (await res.json()) as { rankings: { season: string; teams: { debaters: string }[] } };
    expect(body.rankings.season).toBe("2024-2025");
    expect(body.rankings.teams.length).toBeGreaterThan(0);
  });
});

describe("GET /api/rankings/college-parli/all-time", () => {
  it("ranks finished seasons by counted wins", async () => {
    const res = await getAllTime();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      seasons: string[];
      availableSeasons: string[];
      teams: { school: string; wins: number }[];
      schools: { school: string; wins: number }[];
    };
    expect(body.availableSeasons).toContain("2026-2027");
    expect(body.seasons).not.toContain("2026-2027");
    expect(body.teams[0]?.wins).toBeGreaterThan(0);
    expect(body.schools[0]?.school).toBeTruthy();
  });
});
