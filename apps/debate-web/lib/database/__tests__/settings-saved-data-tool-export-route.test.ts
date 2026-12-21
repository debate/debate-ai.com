/**
 * @fileoverview `GET /api/settings/saved-data?export=tool&collection=<key>`
 * (export one tool's synced data) against a real SQLite database: sign-in
 * required, unknown keys rejected, only the caller's records of that one
 * collection in the file, and the file restores through `POST`. Repeated
 * `collection` params (a tool page's header download for a tool that owns
 * several) give one file with a list per key, named by `name`. A tool that
 * also keeps SQL rows adds `kind` and `table` params: the same file then holds
 * its work kinds and "More saved work" tables too, and restores as a whole.
 * Practice vs AI's own header link carries its opponent personas that way.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { toolDataExportHref } from "@debate-ai/webview/lib/tools/tool-data-export";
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

const exportTool = (collection: string | null) =>
  GET(new NextRequest(`http://localhost/api/settings/saved-data?export=tool${collection === null ? "" : `&collection=${encodeURIComponent(collection)}`}`));

const pin = (roundId: string) => ({ roundId, pinnedAt: 1 });

describe("GET /api/settings/saved-data?export=tool", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.savedToolRecords).values([
      { userId: "user-1", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify(pin("r1")) },
      { userId: "user-1", collection: "flowKeymap", clientId: "next", data: JSON.stringify({ id: "next", keys: ["Tab"] }) },
      { userId: "user-2", collection: "pinnedDebates", clientId: "r9", data: JSON.stringify(pin("r9")) },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await exportTool("pinnedDebates")).status).toBe(401);
  });

  it("rejects a missing or unknown collection with a message", async () => {
    for (const key of [null, "", "retiredTool"]) {
      const res = await exportTool(key);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain("tool");
    }
  });

  it("downloads only the caller's records of that collection, as an attachment", async () => {
    const res = await exportTool("pinnedDebates");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="toolRecords-pinneddebates-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.toolRecords).toEqual({ pinnedDebates: [pin("r1")] });
    expect(file.toolRecordsTruncated).toBe(false);
  });

  it("restores through POST after the records are deleted", async () => {
    const body = await (await exportTool("pinnedDebates")).text();
    await db.delete(schema.savedToolRecords);
    const res = await POST(new NextRequest("http://localhost/api/settings/saved-data", { method: "POST", body }));
    expect(res.status).toBe(200);
    expect((await res.json()).restoredToolRecords).toBe(1);
    expect(await db.select().from(schema.savedToolRecords)).toMatchObject([{ userId: "user-1", collection: "pinnedDebates", clientId: "r1" }]);
  });

  it("puts several collections in one file, named after the tool, and restores them all", async () => {
    const res = await GET(
      new NextRequest("http://localhost/api/settings/saved-data?export=tool&collection=pinnedDebates&collection=flowKeymap&name=Round%20tools"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="toolRecords-round-tools-\d{4}-\d{2}-\d{2}\.json"$/);
    const body = await res.text();
    expect(JSON.parse(body).toolRecords).toEqual({ pinnedDebates: [pin("r1")], flowKeymap: [{ id: "next", keys: ["Tab"] }] });
    await db.delete(schema.savedToolRecords);
    const restored = await POST(new NextRequest("http://localhost/api/settings/saved-data", { method: "POST", body }));
    expect((await restored.json()).restoredToolRecords).toBe(2);
  });

  it("rejects the whole list when any collection is unknown", async () => {
    const res = await GET(new NextRequest("http://localhost/api/settings/saved-data?export=tool&collection=pinnedDebates&collection=retiredTool"));
    expect(res.status).toBe(400);
  });

  it("adds the tool's work kinds and tables to the file, only the caller's, and restores them all", async () => {
    await db.insert(schema.documents).values([
      { title: "Mine", userId: "user-1", content: "<p>case</p>" },
      { title: "Theirs", userId: "user-2" },
    ]);
    const card = (id: string, front: string) => JSON.stringify({ id, type: "qa", front, back: "A." });
    await db.insert(schema.savedLearnCards).values([
      { userId: "user-1", clientId: "c1", data: card("c1", "Mine?") },
      { userId: "user-2", clientId: "c9", data: card("c9", "Theirs?") },
    ]);
    const res = await GET(
      new NextRequest(
        "http://localhost/api/settings/saved-data?export=tool&collection=pinnedDebates&kind=docs&table=quickCards&table=learnCards&name=Reason%20Editor",
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-reason-editor-\d{4}-\d{2}-\d{2}\.json"$/);
    const body = await res.text();
    const file = JSON.parse(body);
    expect(file.toolRecords).toEqual({ pinnedDebates: [pin("r1")] });
    expect(file.docs.map((doc: { title: string }) => doc.title)).toEqual(["Mine"]);
    expect(file.moreSavedWork.learnCards).toMatchObject([{ clientId: "c1", data: { front: "Mine?" } }]);
    expect(file.moreSavedWork.quickCards).toEqual([]);
    expect(body).not.toContain("Theirs");

    await db.delete(schema.savedToolRecords);
    await db.delete(schema.documents);
    await db.delete(schema.savedLearnCards);
    const restored = await POST(new NextRequest("http://localhost/api/settings/saved-data", { method: "POST", body }));
    expect(restored.status).toBe(200);
    const report = await restored.json();
    expect(report.restoredToolRecords).toBe(1);
    expect(report.restored.docs).toBe(1);
    expect(report.restoredMoreSavedWork).toEqual({ learnCards: 1 });
    expect(await db.select({ title: schema.documents.title, userId: schema.documents.userId }).from(schema.documents)).toEqual([
      { title: "Mine", userId: "user-1" },
    ]);
  });

  it("rejects an unknown kind or table, even beside a known collection", async () => {
    for (const extra of ["kind=notAKind", "table=users", "kind=docs&table=users"]) {
      const res = await GET(new NextRequest(`http://localhost/api/settings/saved-data?export=tool&collection=pinnedDebates&${extra}`));
      expect(res.status, extra).toBe(400);
    }
  });

  it("exports kinds alone, without any collection", async () => {
    const res = await GET(new NextRequest("http://localhost/api/settings/saved-data?export=tool&kind=judgeDecisions"));
    expect(res.status).toBe(200);
    const file = await res.json();
    expect(file.judgeDecisions).toEqual([]);
    expect(file).not.toHaveProperty("toolRecords");
  });
  it("Practice vs AI's header link holds the caller's opponent personas with their practice debates, and restores them", async () => {
    const persona = (id: string, name: string) => JSON.stringify({ id, name, notes: "Runs a K.", shared: false, createdAt: 1, updatedAt: 2 });
    await db.insert(schema.savedCustomOpponentPersonas).values([
      { userId: "user-1", clientId: "p1", shared: true, data: persona("p1", "Coach bot") },
      { userId: "user-2", clientId: "p9", data: persona("p9", "Theirs bot") },
    ]);
    const link = toolDataExportHref("/practice/versus-ai", "Practice vs AI");
    expect(link).not.toBeNull();
    expect(new URL(link!, "http://localhost").searchParams.getAll("table")).toEqual(["customOpponentPersonas"]);
    const res = await GET(new NextRequest(`http://localhost${link}`));
    expect(res.status).toBe(200);
    const body = await res.text();
    const file = JSON.parse(body);
    expect(file.practiceRounds).toEqual([]);
    expect(file.moreSavedWork.customOpponentPersonas).toMatchObject([{ clientId: "p1", shared: true, data: { name: "Coach bot" } }]);
    expect(body).not.toContain("Theirs bot");

    await db.delete(schema.savedCustomOpponentPersonas);
    const restored = await POST(new NextRequest("http://localhost/api/settings/saved-data", { method: "POST", body }));
    expect(restored.status).toBe(200);
    expect((await restored.json()).restoredMoreSavedWork).toEqual({ customOpponentPersonas: 1 });
    expect(await db.select({ userId: schema.savedCustomOpponentPersonas.userId, clientId: schema.savedCustomOpponentPersonas.clientId }).from(schema.savedCustomOpponentPersonas)).toEqual([
      { userId: "user-1", clientId: "p1" },
    ]);
  });
});
