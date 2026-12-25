/**
 * @fileoverview `GET /api/rankings/parli-profile` resolves an HS Parli or
 * College Parli handle from saved seasons, and rejects a request with neither
 * parameter.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/rankings/npdl-finished-seasons", () => ({
  loadNpdlSeasons: async () => ({
    fromDatabase: true,
    seasons: {
      "2026-27": {
        season: "2026-27",
        pageUrl: "",
        fetchedAt: "",
        teams: [{ rank: 1, school: "Nueva", region: "CA1", debater1: "Bernhard", debater2: "Savla", points: 58.5 }],
        schools: [{ rank: 1, school: "Nueva", region: "CA1", debater1: null, debater2: null, points: 465 }],
      },
    },
  }),
}));

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => ({}),
  getCorpusDBFromContext: async () => ({}),
}));

vi.mock("@/lib/rankings/college-parli-seed", () => ({
  ensureCollegeParliSeeded: async () => ({ seasons: 1, seeded: false }),
}));

vi.mock("@/lib/rankings/rankings-catalog-store", () => ({
  readCollegeParliIndex: async () => ({ seasons: ["2025-2026"], fetchedAt: "", sourceUrl: "" }),
  readCollegeParliSeason: async () => ({
    season: "2025-2026",
    teams: [
      {
        rank: 1,
        school: "Diablo Valley College",
        debaters: "Adrian Lossada & Jasper Pacheco",
        wins: 53,
        losses: 19,
        rounds: 72,
        winPct: 73.6,
        elimWins: 14,
        elimLosses: 6,
      },
    ],
    schools: [
      {
        rank: 1,
        school: "Stanford University",
        teams: 8,
        wins: 90,
        losses: 40,
        rounds: 130,
        winPct: 69.2,
        elimWins: 20,
        elimLosses: 8,
      },
    ],
    coverage: { meetings: 1, counted: 1, skippedStatus: 0, missingWinner: 0, incomplete: 0, tournaments: 1 },
  }),
}));

const { GET } = await import("@/app/api/rankings/parli-profile/route");

async function get(query: string) {
  const res = await GET(new NextRequest(`https://d.ebate.app/api/rankings/parli-profile${query}`));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("GET /api/rankings/parli-profile", () => {
  it("rejects a request with neither team nor school", async () => {
    const { status, body } = await get("");
    expect(status).toBe(400);
    expect(body.error).toMatch(/team or school/);
  });

  it("finds an HS Parli team and a College Parli school", async () => {
    const team = await get("?team=nueva-bernhard-savla");
    expect(team.status).toBe(200);
    expect(team.body.team).toMatchObject({ level: "hs", school: "Nueva", handle: "nueva-bernhard-savla" });

    const school = await get("?school=stanford");
    expect(school.status).toBe(200);
    expect(school.body.school).toMatchObject({ level: "college", name: "Stanford University", handle: "stanford" });
  });
});
