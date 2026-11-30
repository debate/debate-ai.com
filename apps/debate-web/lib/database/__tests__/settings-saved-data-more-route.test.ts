/**
 * @fileoverview `GET /api/settings/saved-data/more/[key]` (Settings → More
 * saved work → Manage) against a real SQLite database: unknown keys and
 * signed-out callers rejected, bad paging and search rejected, only the
 * caller's rows listed, and one row downloaded by id.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => signedInAs,
  getSession: async () => (signedInAs ? { user: { id: signedInAs, name: "Ada" } } : null),
}));

const { GET } = await import("@/app/api/settings/saved-data/more/[key]/route");

const get = (key: string, search = "") => GET(new NextRequest(`http://localhost/api/settings/saved-data/more/${key}${search}`), { params: Promise.resolve({ key }) });

describe("GET /api/settings/saved-data/more/[key]", () => {
  let mineId = 0;
  let theirsId = 0;

  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    const rows = await db
      .insert(schema.savedLearnDecks)
      .values([
        { userId: "user-1", clientId: "d1", data: JSON.stringify({ name: "Mine" }) },
        { userId: "user-2", clientId: "d9", data: JSON.stringify({ name: "Theirs" }) },
      ])
      .returning({ id: schema.savedLearnDecks.id });
    [mineId, theirsId] = rows.map((r) => r.id);
  });

  it("404s a key that isn't a More saved work table", async () => {
    for (const key of ["docs", "pinnedDebates", "nope"]) expect((await get(key)).status).toBe(404);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("learnDecks")).status).toBe(401);
  });

  it("rejects bad paging and over-long searches", async () => {
    for (const search of ["?offset=-1", "?limit=0", "?limit=101", "?offset=x", `?q=${"a".repeat(101)}`]) expect((await get("learnDecks", search)).status).toBe(400);
  });

  it("lists only the caller's rows, read-only", async () => {
    const res = await get("learnDecks");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ hasMore: false, deletable: false, items: [{ id: mineId, title: "Mine", href: "/reason-editor?flashcardDeck=d1" }] });
    expect(JSON.stringify(body)).not.toContain("Theirs");
  });

  it("downloads one of the caller's rows by id, and 404s anyone else's", async () => {
    const res = await get("learnDecks", `?id=${mineId}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="moreSavedWork-learndecks-${mineId}.json"`);
    expect((await res.json()).moreSavedWork.learnDecks).toMatchObject([{ clientId: "d1", data: { name: "Mine" } }]);
    expect((await get("learnDecks", `?id=${theirsId}`)).status).toBe(404);
    expect((await get("learnDecks", "?id=abc")).status).toBe(400);
  });
});
