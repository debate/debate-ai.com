/**
 * @fileoverview `GET /api/settings/saved-data/tools/[collection]` (Settings →
 * Tool data → Manage) against a real SQLite database: unknown collections and
 * signed-out callers rejected, bad paging and search rejected, only the
 * caller's records listed, and one record downloaded by id.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => signedInAs,
  getSessionOrUnavailable: async () => (signedInAs ? { user: { id: signedInAs, name: "Ada" } } : null),
}));

const { GET } = await import("@/app/api/settings/saved-data/tools/[collection]/route");

const get = (collection: string, search = "") =>
  GET(new NextRequest(`http://localhost/api/settings/saved-data/tools/${collection}${search}`), { params: Promise.resolve({ collection }) });

describe("GET /api/settings/saved-data/tools/[collection]", () => {
  let mineId = 0;
  let theirsId = 0;

  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    const rows = await db
      .insert(schema.savedToolRecords)
      .values([
        { userId: "user-1", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ judgeId: "j1", roundsJudged: 3 }) },
        { userId: "user-2", collection: "judgeProfiles", clientId: "j9", data: JSON.stringify({ judgeId: "j9", name: "Theirs" }) },
      ])
      .returning({ id: schema.savedToolRecords.id });
    [mineId, theirsId] = rows.map((r) => r.id);
  });

  it("404s a collection that isn't listable tool data", async () => {
    for (const collection of ["docs", "learnDecks", "debateVideoWatchHistory", "nope"]) expect((await get(collection)).status).toBe(404);
  });

  it("titles a favourite video by its title from the video library", async () => {
    await db.insert(schema.videos).values({ videoId: "dQw4w9WgXcQ", source: "round", title: "2024 TOC Finals" });
    await db.insert(schema.savedToolRecords).values({ userId: "user-1", collection: "debateVideosFavorites", clientId: "dQw4w9WgXcQ", data: JSON.stringify({ videoId: "dQw4w9WgXcQ" }) });
    const body = await (await get("debateVideosFavorites")).json();
    expect(body.items.map((item: { title: string; href: string }) => [item.title, item.href])).toEqual([["2024 TOC Finals", "/videos/watch/dQw4w9WgXcQ"]]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("judgeProfiles")).status).toBe(401);
  });

  it("rejects bad paging and over-long searches", async () => {
    for (const search of ["?offset=-1", "?limit=0", "?limit=101", "?offset=x", `?q=${"a".repeat(101)}`]) expect((await get("judgeProfiles", search)).status).toBe(400);
  });

  it("lists only the caller's records, read-only", async () => {
    const res = await get("judgeProfiles");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ hasMore: false, deletable: false, items: [{ id: mineId, title: "j1 · 3 rounds", href: "/research?section=judges&judge=j1" }] });
    expect(JSON.stringify(body)).not.toContain("Theirs");
  });

  it("downloads one of the caller's records by id, and 404s anyone else's", async () => {
    const res = await get("judgeProfiles", `?id=${mineId}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="toolRecords-judgeprofiles-${mineId}.json"`);
    expect((await res.json()).toolRecords.judgeProfiles).toEqual([{ judgeId: "j1", roundsJudged: 3 }]);
    expect((await get("judgeProfiles", `?id=${theirsId}`)).status).toBe(404);
    expect((await get("judgeProfiles", "?id=abc")).status).toBe(400);
  });
});
