/**
 * @fileoverview `GET /api/rankings/npdl` when D1 can't be read: no JSON
 * snapshot fallback — the route answers 503 with null rankings.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { NPDL_SEASONS } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => {
    throw new Error("no D1 binding");
  },
  getCorpusDBFromContext: async () => {
    throw new Error("no D1 binding");
  },
}));
vi.spyOn(console, "error").mockImplementation(() => {});

const { GET } = await import("@/app/api/rankings/npdl/route");

async function get(query = "") {
  const res = await GET(new NextRequest(`https://d.ebate.app/api/rankings/npdl${query}`));
  return { status: res.status, cache: res.headers.get("Cache-Control"), body: (await res.json()) as Record<string, any> };
}

describe("GET /api/rankings/npdl without D1", () => {
  it("answers 503 with null rankings (no JSON fallback)", async () => {
    const { status, cache, body } = await get("?season=2024-25");
    expect(status).toBe(503);
    expect(cache).toBe("no-store");
    expect(body.source).toBe("database");
    expect(body.seasons).toEqual(NPDL_SEASONS);
    expect(body.rankings).toBeNull();
    expect(body.error).toMatch(/database unavailable/);
  });

  it("rejects a season the league never ranked", async () => {
    expect((await get("?season=2015-16")).status).toBe(400);
  });
});
