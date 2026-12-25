/**
 * @fileoverview GET `/api/videos` against a real SQLite library: an empty
 * favourites id list returns nothing, a seeded page returns the stored
 * videos, and a query-string page still serializes as JSON.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";

type Db = Awaited<ReturnType<typeof freshSchemaDb>>;

let db: Db;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@debate-ai/videos", async (importActual) => ({
  ...(await importActual<typeof import("@debate-ai/videos")>()),
  loadVideoTeamRanks: async () => ({}),
}));

const route = await import("@/app/api/videos/route");

beforeEach(async () => {
  db = await freshSchemaDb();
  await db.insert(schema.videos).values({
    videoId: "feed1",
    source: "lecture",
    title: "Lecture feed1",
    channel: "Debate Channel",
    publishedAt: "2026-01-02T00:00:00.000Z",
    publishedMs: Date.parse("2026-01-02T00:00:00.000Z"),
  });
});

describe("GET /api/videos", () => {
  it("returns nothing when the favourites filter sends an empty id list", async () => {
    const res = await route.GET(new NextRequest("https://debate-ai.com/api/videos?ids="));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ videos: [], total: 0, hasMore: false });
  });

  it("returns a page of stored videos", async () => {
    const res = await route.GET(new NextRequest("https://debate-ai.com/api/videos?source=lecture&limit=10"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { videos: unknown[]; total: number };
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.videos.length).toBeGreaterThanOrEqual(1);
  });
});
