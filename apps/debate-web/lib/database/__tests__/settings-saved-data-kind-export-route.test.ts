/**
 * @fileoverview `GET /api/settings/saved-data?export=kind&kind=<kind>` (export
 * one work kind, the Word Count and Speech Documents header downloads) against
 * a real SQLite database: sign-in required, unknown kinds rejected, only the
 * caller's rows of that kind in the file, and the file restores through `POST`.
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

const { GET, POST } = await import("@/app/api/settings/saved-data/route");

const exportKind = (kind: string | null) =>
  GET(new NextRequest(`http://localhost/api/settings/saved-data?export=kind${kind === null ? "" : `&kind=${encodeURIComponent(kind)}`}`));

const wcRound = (roundId: string) => JSON.stringify({ roundId, submittedSpeeches: [{ id: "s1" }] });

describe("GET /api/settings/saved-data?export=kind", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.savedWordCountRounds).values([
      { userId: "user-1", clientId: "r1", data: wcRound("r1") },
      { userId: "user-2", clientId: "r9", data: wcRound("r9") },
    ]);
    await db.insert(schema.savedSpeechSendLog).values({ userId: "user-1", clientId: "e1", data: JSON.stringify({ id: "e1", text: "Card text", preview: "Card", atEnd: true, sentAt: 1 }) });
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await exportKind("wordCountRounds")).status).toBe(401);
  });

  it("rejects a missing or unknown kind with a message", async () => {
    for (const kind of [null, "", "tournamentResults", "onlineDebates", "toolRecords"]) {
      const res = await exportKind(kind);
      expect(res.status, String(kind)).toBe(400);
      expect((await res.json()).error).toContain("saved work");
    }
  });

  it("downloads only the caller's rows of that kind, as an attachment", async () => {
    const res = await exportKind("wordCountRounds");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="wordCountRounds-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.wordCountRounds).toMatchObject([{ kind: "wordCountRounds", roundId: "r1", data: { roundId: "r1" } }]);
    expect(Object.keys(file).sort()).toEqual(["exportedAt", "limitPerKind", "truncated", "wordCountRounds"]);
    expect(file.truncated).toEqual([]);
  });

  it("restores sent speeches through POST after they are deleted", async () => {
    const body = await (await exportKind("speeches")).text();
    expect(JSON.parse(body).speeches).toHaveLength(1);
    await db.delete(schema.savedSpeechSendLog);
    const res = await POST(new NextRequest("http://localhost/api/settings/saved-data", { method: "POST", body }));
    expect(res.status).toBe(200);
    expect((await res.json()).restored).toMatchObject({ speeches: 1 });
    expect(await db.select().from(schema.savedSpeechSendLog)).toMatchObject([{ userId: "user-1" }]);
  });
});
