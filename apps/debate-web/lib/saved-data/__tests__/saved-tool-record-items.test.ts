/** @fileoverview Settings → Tool data → Manage: per-record titles, owner-scoped pages and one-record export, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { savedToolRecords, user } from "../../database/schema";
import { parseRestoreFile, restoreOwnSavedData } from "../saved-data-restore";
import { SQL_TOOL_TITLE_MAX } from "../saved-sql-tool-items";
import {
  exportOwnToolRecordItem,
  findListableToolCollection,
  listOwnToolRecordItemsPage,
  toolRecordItemTitle,
  UNLISTED_TOOL_COLLECTIONS,
} from "../saved-tool-record-items";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const NOW = new Date("2026-11-30T12:00:00.000Z");

describe("toolRecordItemTitle", () => {
  it("reads the first title-like field a record holds", () => {
    expect(toolRecordItemTitle("Judge Profiles", JSON.stringify({ judgeId: "j1", name: "Judge Lee", topic: "x" }), "j1")).toBe("Judge Lee");
    expect(toolRecordItemTitle("Prep Notes", JSON.stringify({ id: "n1", title: "  Aff   blocks ", name: "ignored" }), "n1")).toBe("Aff blocks");
    expect(toolRecordItemTitle("Brainstorm", JSON.stringify({ id: "b1", text: "<p>Heg <b>good</b></p>" }), "b1")).toBe("Heg good");
  });

  it("falls back to the tool's label and the record's id", () => {
    expect(toolRecordItemTitle("Pinned Debates", JSON.stringify({ roundId: "r-12", pinnedAt: 1 }), "r-12")).toBe("Pinned Debates · r-12");
    expect(toolRecordItemTitle("Pinned Debates", "not json", "r-1")).toBe("Pinned Debates · r-1");
    expect(toolRecordItemTitle("Pinned Debates", "[]", " ")).toBe("Pinned Debates");
    expect(toolRecordItemTitle("Notes", JSON.stringify({ title: 42, name: "   " }), "n")).toBe("Notes · n");
  });

  it("clips long titles", () => {
    const title = toolRecordItemTitle("Notes", JSON.stringify({ title: "x".repeat(300) }), "n");
    expect(title).toHaveLength(SQL_TOOL_TITLE_MAX);
    expect(title.endsWith("…")).toBe(true);
  });
});

describe("findListableToolCollection", () => {
  it("lists catalog collections but not watch history or unknown keys", () => {
    expect(findListableToolCollection("pinnedDebates")?.href).toBe("/debate");
    expect(UNLISTED_TOOL_COLLECTIONS.has("debateVideoWatchHistory")).toBe(true);
    expect(findListableToolCollection("debateVideoWatchHistory")).toBeUndefined();
    expect(findListableToolCollection("nope")).toBeUndefined();
  });
});

describe("listOwnToolRecordItemsPage", () => {
  async function seeded() {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ judgeId: "j1", name: "Judge Lee" }), updatedAt: new Date("2026-11-01") },
      { userId: "a", collection: "judgeProfiles", clientId: "j2", data: JSON.stringify({ judgeId: "j2", name: "Judge Kim" }), updatedAt: new Date("2026-11-03") },
      { userId: "a", collection: "judgeProfiles", clientId: "j3", data: JSON.stringify({ judgeId: "j3" }), updatedAt: new Date("2026-11-02") },
      { userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1" }) },
      { userId: "b", collection: "judgeProfiles", clientId: "j9", data: JSON.stringify({ judgeId: "j9", name: "Theirs" }) },
    ]);
    return db;
  }

  it("lists only the caller's records in that collection, newest first, linked to the tool", async () => {
    const db = await seeded();
    const page = await listOwnToolRecordItemsPage(db, "a", "judgeProfiles");
    expect(page).toMatchObject({ hasMore: false, deletable: false });
    expect(page!.items.map((item) => [item.title, item.href])).toEqual([
      ["Judge Kim", "/research"],
      ["Judge Profiles · j3", "/research"],
      ["Judge Lee", "/research"],
    ]);
    expect(JSON.stringify(page)).not.toContain("Theirs");
  });

  it("pages with limit and offset", async () => {
    const db = await seeded();
    const first = await listOwnToolRecordItemsPage(db, "a", "judgeProfiles", 2, 0);
    expect(first!.items.map((item) => item.title)).toEqual(["Judge Kim", "Judge Profiles · j3"]);
    expect(first!.hasMore).toBe(true);
    const second = await listOwnToolRecordItemsPage(db, "a", "judgeProfiles", 2, 2);
    expect(second!.items.map((item) => item.title)).toEqual(["Judge Lee"]);
    expect(second!.hasMore).toBe(false);
  });

  it("filters by title, case-insensitively", async () => {
    const db = await seeded();
    const page = await listOwnToolRecordItemsPage(db, "a", "judgeProfiles", 25, 0, "  LEE ");
    expect(page!.items.map((item) => item.title)).toEqual(["Judge Lee"]);
    expect((await listOwnToolRecordItemsPage(db, "a", "judgeProfiles", 25, 0, "zzz"))!.items).toEqual([]);
  });

  it("returns null for an unknown or unlisted collection", async () => {
    const db = await seeded();
    expect(await listOwnToolRecordItemsPage(db, "a", "nope")).toBeNull();
    expect(await listOwnToolRecordItemsPage(db, "a", "debateVideoWatchHistory")).toBeNull();
  });
});

describe("exportOwnToolRecordItem", () => {
  it("downloads one of the caller's records in Export all's tool-data shape", async () => {
    const db = await freshDb();
    const [mine] = await db
      .insert(savedToolRecords)
      .values({ userId: "a", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ judgeId: "j1", name: "Judge Lee" }) })
      .returning({ id: savedToolRecords.id });
    const file = await exportOwnToolRecordItem(db, "a", "judgeProfiles", mine.id, NOW);
    expect(file!.filename).toBe(`toolRecords-judgeprofiles-${mine.id}.json`);
    expect(JSON.parse(file!.body)).toEqual({
      exportedAt: NOW.toISOString(),
      toolRecords: { judgeProfiles: [{ judgeId: "j1", name: "Judge Lee" }] },
      toolRecordsTruncated: false,
    });
  });

  it("returns null for another user's record, another collection's id, or an unlisted collection", async () => {
    const db = await freshDb();
    const [theirs] = await db
      .insert(savedToolRecords)
      .values({ userId: "b", collection: "judgeProfiles", clientId: "j9", data: "{}" })
      .returning({ id: savedToolRecords.id });
    const [pin] = await db
      .insert(savedToolRecords)
      .values({ userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1" }) })
      .returning({ id: savedToolRecords.id });
    expect(await exportOwnToolRecordItem(db, "a", "judgeProfiles", theirs.id)).toBeNull();
    expect(await exportOwnToolRecordItem(db, "a", "judgeProfiles", pin.id)).toBeNull();
    expect(await exportOwnToolRecordItem(db, "a", "debateVideoWatchHistory", pin.id)).toBeNull();
  });

  it("round-trips: Export one record → delete it → Restore brings it back", async () => {
    const db = await freshDb();
    const [mine] = await db
      .insert(savedToolRecords)
      .values({ userId: "a", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ judgeId: "j1", name: "Judge Lee" }) })
      .returning({ id: savedToolRecords.id });
    const file = await exportOwnToolRecordItem(db, "a", "judgeProfiles", mine.id, NOW);
    await db.delete(savedToolRecords).where(eq(savedToolRecords.id, mine.id));

    const parsed = parseRestoreFile(JSON.parse(file!.body));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const report = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW, toolRecords: parsed.toolRecords, moreSavedWork: parsed.moreSavedWork });
    expect(report.restoredToolRecords).toBe(1);
    const rows = await db
      .select({ clientId: savedToolRecords.clientId, data: savedToolRecords.data })
      .from(savedToolRecords)
      .where(and(eq(savedToolRecords.userId, "a"), eq(savedToolRecords.collection, "judgeProfiles")));
    expect(rows).toHaveLength(1);
    expect(rows[0].clientId).toBe("j1");
    expect(JSON.parse(rows[0].data)).toMatchObject({ name: "Judge Lee" });
  });
});
