/**
 * @fileoverview `GET /api/settings/saved-data/recent` (the homepage's
 * "Continue where you left off" strip) against a real SQLite database:
 * signed-out callers and bad limits rejected, only the caller's rows merged.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => signedInAs }));

const { GET } = await import("@/app/api/settings/saved-data/recent/route");

const get = (search = "") => GET(new NextRequest(`http://localhost/api/settings/saved-data/recent${search}`));

describe("GET /api/settings/saved-data/recent", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.documents).values([
      { title: "Mine", userId: "user-1", updatedAt: new Date("2024-02-01") },
      { title: "Theirs", userId: "user-2", updatedAt: new Date("2024-03-01") },
    ]);
    await db.insert(schema.savedFlows).values({ userId: "user-1", clientId: 3, label: "Flow", data: "{}", updatedAt: new Date("2024-01-01") });
  });

  it("401s a signed-out caller", async () => {
    signedInAs = null;
    expect((await get()).status).toBe(401);
  });

  it("400s a limit outside 1..24", async () => {
    for (const q of ["?limit=0", "?limit=25", "?limit=abc", "?limit=1.5"]) expect((await get(q)).status).toBe(400);
  });

  it("lists only the caller's work, newest first, tagged by kind", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items.map((i: { kind: string; title: string }) => [i.kind, i.title])).toEqual([
      ["docs", "Mine"],
      ["flows", "Flow"],
    ]);
  });

  it("honours limit", async () => {
    const body = await (await get("?limit=1")).json();
    expect(body.items).toHaveLength(1);
  });
});
