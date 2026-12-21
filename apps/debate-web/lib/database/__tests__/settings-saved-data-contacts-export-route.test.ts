/**
 * @fileoverview `GET /api/settings/saved-data?export=contacts` (the Contacts
 * header download) against a real SQLite database: sign-in required, only the
 * caller's contacts in the file (by name and email, never ids), and a file even
 * with nothing saved. Every `TOOL_EXPORT_MODES` link (including this one) is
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

describe("GET /api/settings/saved-data?export=contacts", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2", "user-3"].map((id) => ({ id, name: `Name ${id}`, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.contacts).values([
      { requesterId: "user-1", addresseeId: "user-2", status: "accepted" },
      { requesterId: "user-2", addresseeId: "user-3", status: "accepted" },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("/api/settings/saved-data?export=contacts")).status).toBe(401);
  });

  it("downloads only the caller's contacts as an attachment", async () => {
    const res = await get("/api/settings/saved-data?export=contacts");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-contacts-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.contacts.contacts).toEqual([expect.objectContaining({ name: "Name user-2", email: "user-2@example.com", startedBy: "you" })]);
    expect(file.truncated).toEqual([]);
    const text = JSON.stringify(file);
    expect(text).not.toContain("user-3");
    expect(text).not.toContain('"user-2"');
  });

  it("still gives a file to someone with no contacts", async () => {
    signedInAs = "user-9";
    const file = await (await get("/api/settings/saved-data?export=contacts")).json();
    expect(file.contacts).toEqual({ contacts: [], requests: [], blocked: [], groups: [] });
  });
});
