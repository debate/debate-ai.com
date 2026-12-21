/**
 * @fileoverview `GET /api/settings/saved-data?export=settings` (export only
 * the account settings) against a real SQLite database: sign-in required, an
 * attachment holding only the caller's settings, and `{}` when none are saved.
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

const exportSettings = () => GET(new NextRequest("http://localhost/api/settings/saved-data?export=settings"));

describe("GET /api/settings/saved-data?export=settings", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2", "user-3"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.userSettings).values([
      { userId: "user-1", themeMode: "dark", fontSize: 18, createdAt: now, updatedAt: now },
      { userId: "user-2", colorTheme: "elegant-luxury", createdAt: now, updatedAt: now },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await exportSettings()).status).toBe(401);
  });

  it("downloads only the caller's settings, as an attachment", async () => {
    const res = await exportSettings();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-settings-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(Object.keys(file).sort()).toEqual(["exportedAt", "settings"]);
    expect(file.settings).toEqual({ fontSize: 18, themeMode: "dark" });
    expect(JSON.stringify(file)).not.toContain("elegant-luxury");
  });

  it("answers an empty settings object for an account with none saved", async () => {
    signedInAs = "user-3";
    const res = await exportSettings();
    expect(res.status).toBe(200);
    expect((await res.json()).settings).toEqual({});
  });
});
