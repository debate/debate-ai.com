/**
 * @fileoverview `GET /api/settings/saved-data?export=notifications` (the
 * Notifications header download) against a real SQLite database: sign-in
 * required, only the caller's notifications in the file, and a file even with
 * nothing saved. Every `TOOL_EXPORT_MODES` link (including this one) is
 * checked in `settings-saved-data-predictions-export-route.test.ts`.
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

const { GET } = await import("@/app/api/settings/saved-data/route");

const get = (link: string) => GET(new NextRequest(`http://localhost${link}`));

describe("GET /api/settings/saved-data?export=notifications", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.notifications).values([
      { userId: "user-1", type: "round_invite", title: "You're invited to Round 3", link: "/debate/r3" },
      { userId: "user-2", type: "round_invite", title: "Their private invite" },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("/api/settings/saved-data?export=notifications")).status).toBe(401);
  });

  it("downloads only the caller's notifications as an attachment", async () => {
    const res = await get("/api/settings/saved-data?export=notifications");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-notifications-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.notifications).toEqual([expect.objectContaining({ type: "round_invite", title: "You're invited to Round 3", link: "/debate/r3", readAt: null })]);
    expect(file.truncated).toEqual([]);
    expect(JSON.stringify(file)).not.toContain("Their private invite");
  });

  it("still gives a file to someone with no notifications", async () => {
    signedInAs = "user-3";
    const file = await (await get("/api/settings/saved-data?export=notifications")).json();
    expect(file.notifications).toEqual([]);
  });
});
