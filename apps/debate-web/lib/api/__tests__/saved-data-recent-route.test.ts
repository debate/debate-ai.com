/**
 * @fileoverview `/api/settings/saved-data/recent` against a real SQLite
 * database: session required, limit validation, and only the caller's work.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "alex";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getUserIdOrUnavailable: async () => signedInAs }));

const route = await import("@/app/api/settings/saved-data/recent/route");

const get = (query = "") => route.GET(new NextRequest(`https://debate-ai.com/api/settings/saved-data/recent${query}`));

describe("/api/settings/saved-data/recent", () => {
  beforeEach(async () => {
    signedInAs = "alex";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["alex", "sam"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
  });

  it("needs a session", async () => {
    signedInAs = null;
    expect((await get()).status).toBe(401);
  });

  it("rejects a bad limit before touching the database", async () => {
    for (const q of ["?limit=0", "?limit=26", "?limit=abc"]) expect((await get(q)).status).toBe(400);
  });

  it("rejects an over-long or control-character search before the session check", async () => {
    signedInAs = null;
    expect((await get(`?q=${"x".repeat(101)}`)).status).toBe(400);
    expect((await get("?q=a%00b")).status).toBe(400);
  });

  it("filters the caller's work by title with ?q=", async () => {
    await db.insert(schema.documents).values([
      { title: "Aff case", userId: "alex", updatedAt: new Date("2024-02-01") },
      { title: "Neg blocks", userId: "alex", updatedAt: new Date("2024-03-01") },
      { title: "Sam's aff", userId: "sam", updatedAt: new Date("2024-04-01") },
    ]);
    await db.insert(schema.savedFlows).values({ userId: "alex", clientId: 3, label: "Aff flow", data: "{}", updatedAt: new Date("2024-01-01") });

    const res = await get("?limit=5&q=%20AFF%20");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ kind: string; title: string }> };
    expect(body.items.map((i) => [i.kind, i.title])).toEqual([
      ["docs", "Aff case"],
      ["flows", "Aff flow"],
    ]);
  });

  it("lists only the caller's recent work, newest first", async () => {
    await db.insert(schema.documents).values([
      { title: "Aff case", userId: "alex", updatedAt: new Date("2024-02-01") },
      { title: "Sam's secret", userId: "sam", updatedAt: new Date("2024-03-01") },
    ]);
    await db.insert(schema.savedFlows).values({ userId: "alex", clientId: 3, label: "Semis", data: "{}", updatedAt: new Date("2024-01-01") });

    const res = await get("?limit=5");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ kind: string; title: string }> };
    expect(body.items.map((i) => [i.kind, i.title])).toEqual([
      ["docs", "Aff case"],
      ["flows", "Semis"],
    ]);
  });
});
