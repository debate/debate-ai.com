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
  LINKED_RECORD_COLLECTIONS,
  PLAYLIST_ID_MAX,
  SUMMARY_ROUND_ID_MAX,
  listOwnToolRecordItemsPage,
  toolRecordItemHref,
  toolRecordItemTitle,
  UNLISTED_TOOL_COLLECTIONS,
  VIDEO_RECORD_COLLECTIONS,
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

describe("toolRecordItemHref", () => {
  const VIDEO = "dQw4w9WgXcQ";
  const href = (collection: string, data: unknown, clientId = "") =>
    toolRecordItemHref(collection, "/tool", typeof data === "string" ? data : JSON.stringify(data), clientId);

  it("opens each video record's video", () => {
    expect(href("debateVideosFavorites", { videoId: VIDEO, addedAt: 1 }, VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("debateVideosHidden", { videoId: VIDEO }, VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("debateVideoReports", { id: "rep-1", videoId: VIDEO, title: "Bad audio", report: "x" }, "rep-1")).toBe(`/videos/watch/${VIDEO}`);
    expect(href("speechOutcomeRuns", { id: `${VIDEO}::1AC::judge`, videoId: VIDEO }, `${VIDEO}::1AC::judge`)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("videoFlowCharts", { videoId: VIDEO, chart: "{}" }, VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    // Every collection in the set links somewhere other than the tool page.
    for (const collection of VIDEO_RECORD_COLLECTIONS) expect(href(collection, { videoId: VIDEO }, VIDEO)).not.toBe("/tool");
  });

  it("falls back to the client id only where it is the video id", () => {
    expect(href("debateVideosFavorites", "not json", VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("videoFlowCharts", {}, ` ${VIDEO} `)).toBe(`/videos/watch/${VIDEO}`);
    // A report's client id is the report's own id, never a video.
    expect(href("debateVideoReports", {}, VIDEO)).toBe("/tool");
  });

  it("opens the tool page for a missing or malformed video id", () => {
    expect(href("debateVideosFavorites", {}, "")).toBe("/tool");
    expect(href("debateVideosFavorites", { videoId: "short" }, "short")).toBe("/tool");
    expect(href("debateVideosFavorites", { videoId: "../../evil/x" }, "x")).toBe("/tool");
    expect(href("debateVideosFavorites", { videoId: 42 }, "abc")).toBe("/tool");
  });

  it("opens a public playlist's page, and My Playlists for a private one", () => {
    expect(href("debateVideoPlaylists", { id: "pl_abc", name: "Neg prep", isPublic: true }, "pl_abc")).toBe("/videos/playlists/pl_abc");
    expect(href("debateVideoPlaylists", { id: "pl a/b", isPublic: true }, "pl a/b")).toBe("/videos/playlists/pl%20a%2Fb");
    expect(href("debateVideoPlaylists", { id: "pl_abc", isPublic: false }, "pl_abc")).toBe("/videos/favorites?playlist=pl_abc");
    expect(href("debateVideoPlaylists", { id: "pl_abc" }, "pl_abc")).toBe("/videos/favorites?playlist=pl_abc");
    // Only a real `true` counts as public; anything else is the user's private copy.
    expect(href("debateVideoPlaylists", { isPublic: "true" }, "pl_abc")).toBe("/videos/favorites?playlist=pl_abc");
    expect(href("debateVideoPlaylists", { isPublic: true }, " ")).toBe("/tool");
  });

  it("encodes a private playlist id and falls back to the row's client id", () => {
    expect(href("debateVideoPlaylists", { id: " pl a/b&c " }, "x")).toBe("/videos/favorites?playlist=pl%20a%2Fb%26c");
    expect(href("debateVideoPlaylists", { id: 42, name: "Neg prep" }, "pl_row")).toBe("/videos/favorites?playlist=pl_row");
    expect(href("debateVideoPlaylists", { id: "" }, " pl_row ")).toBe("/videos/favorites?playlist=pl_row");
  });

  it("opens the tool page for a blank, overlong or control-character playlist id", () => {
    expect(href("debateVideoPlaylists", {}, "")).toBe("/tool");
    expect(href("debateVideoPlaylists", "garbage", "  ")).toBe("/tool");
    const long = `pl_${"a".repeat(PLAYLIST_ID_MAX)}`;
    expect(href("debateVideoPlaylists", { id: long }, long)).toBe("/tool");
    expect(href("debateVideoPlaylists", { id: "pl\nabc" }, "pl\nabc")).toBe("/tool");
    expect(href("debateVideoPlaylists", { id: "pl\u0000abc", isPublic: true }, "")).toBe("/tool");
    // A bad stored id still links through a well-formed client id.
    expect(href("debateVideoPlaylists", { id: "pl\u007fx" }, "pl_ok")).toBe("/videos/favorites?playlist=pl_ok");
    const max = "p".repeat(PLAYLIST_ID_MAX);
    expect(href("debateVideoPlaylists", { id: max }, "")).toBe(`/videos/favorites?playlist=${max}`);
  });

  it("opens a docs page flow chart's page, but only on this site", () => {
    expect(href("pageFlowCharts", { pageKey: "/docs/features/flow" }, "/docs/features/flow")).toBe("/docs/features/flow");
    expect(href("pageFlowCharts", "garbage", "/docs/x")).toBe("/docs/x");
    for (const pageKey of ["//evil.example", "/\\evil.example", "https://evil.example/", "javascript:alert(1)", "docs/x", "/docs/x y", "/docs/\nx", ""]) {
      expect(href("pageFlowCharts", { pageKey }, pageKey)).toBe("/tool");
    }
  });

  it("opens a pinned debate's round", () => {
    expect(href("pinnedDebates", { roundId: "1733500000000", pinnedAt: 1 }, "1733500000000")).toBe("/debate?roundId=1733500000000");
    expect(href("pinnedDebates", { roundId: 42 }, "")).toBe("/debate?roundId=42");
    // Falls back to the row's client id, which is the round id.
    expect(href("pinnedDebates", "not json", " 17 ")).toBe("/debate?roundId=17");
  });

  it("opens the tool page for a pinned debate without a usable round id", () => {
    for (const roundId of ["r1", "0", "-3", "1.5", "1e3", "12abc", " ", "9007199254740993", "1&flowId=2"]) {
      expect(href("pinnedDebates", { roundId, isPublic: true }, roundId)).toBe("/tool");
    }
    expect(href("pinnedDebates", { roundId: Number.NaN }, "")).toBe("/tool");
    expect(href("pinnedDebates", { roundId: { id: 5 } }, "")).toBe("/tool");
  });

  it("opens a prep note's flow when it is attached to a flow argument", () => {
    expect(href("prepNotes", { id: "n1", flowId: 1733500000001, boxPath: [0, 1], text: "Extend" }, "n1")).toBe("/debate?flowId=1733500000001");
    expect(href("prepNotes", { id: "n1", flowId: "88", boxPath: [] }, "n1")).toBe("/debate?flowId=88");
  });

  it("opens a round-wide prep note's flow summary", () => {
    // A round-anchored note's roundId is a Practice Rounds id, not a /debate round.
    expect(href("prepNotes", { id: "n2", roundId: "1733500000000", text: "Read the K" }, "n2")).toBe("/summaries?round=1733500000000");
    expect(href("prepNotes", { id: "n4", roundId: "  Quarters / Aff #2 " }, "n4")).toBe("/summaries?round=Quarters%20%2F%20Aff%20%232");
    // A malformed flowId never falls through to the round link.
    expect(href("prepNotes", { id: "n3", flowId: "abc", roundId: "r1" }, "123")).toBe("/tool");
    expect(href("prepNotes", { id: "n5", roundId: "   " }, "n5")).toBe("/tool");
    expect(href("prepNotes", { id: "n6", roundId: 42 }, "n6")).toBe("/tool");
    expect(href("prepNotes", { id: "n7", roundId: "a\nb" }, "n7")).toBe("/tool");
    expect(href("prepNotes", { id: "n8", roundId: "x".repeat(SUMMARY_ROUND_ID_MAX + 1) }, "n8")).toBe("/tool");
  });

  it("opens a flow summary's card on /summaries", () => {
    expect(href("flowSummaries", { roundId: "round-1", summaries: [] }, "round-1")).toBe("/summaries?round=round-1");
    // Falls back to the row's client id (the collection's idField is roundId).
    expect(href("flowSummaries", { summaries: [] }, "Semis?x=1&y")).toBe("/summaries?round=Semis%3Fx%3D1%26y");
    expect(href("flowSummaries", { roundId: "" }, " ")).toBe("/tool");
    expect(href("flowSummaries", "not json", "r9")).toBe("/summaries?round=r9");
  });

  it("opens a speech document link's document", () => {
    expect(href("speechDocLinks", { docId: 314, title: "1AC", linkedAt: 1 }, "314")).toBe("/reason-editor?doc=314");
    expect(href("speechDocLinks", { docId: 0, title: "x" }, "0")).toBe("/tool");
    expect(href("speechDocLinks", { title: "x" }, "314")).toBe("/tool");
  });

  it("opens the tool page for every other collection", () => {
    expect(href("judgeProfiles", { judgeId: "j1", videoId: VIDEO, pageKey: "/x", roundId: 5, flowId: 6, docId: 7 }, "j1")).toBe("/tool");
    // Inherited object keys never count as a linked collection.
    expect(href("constructor", { roundId: 5 }, "5")).toBe("/tool");
    expect(href("__proto__", { roundId: 5 }, "5")).toBe("/tool");
  });

  it("links every collection it names to a real catalog entry", () => {
    for (const collection of Object.keys(LINKED_RECORD_COLLECTIONS)) expect(findListableToolCollection(collection)).toBeDefined();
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

  it("links a record to its own page where it has one", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "debateVideosFavorites", clientId: "dQw4w9WgXcQ", data: JSON.stringify({ videoId: "dQw4w9WgXcQ" }), updatedAt: new Date("2026-11-02") },
      { userId: "a", collection: "debateVideosFavorites", clientId: "bad", data: JSON.stringify({ videoId: "bad" }), updatedAt: new Date("2026-11-01") },
    ]);
    const page = await listOwnToolRecordItemsPage(db, "a", "debateVideosFavorites");
    expect(page!.items.map((item) => item.href)).toEqual(["/videos/watch/dQw4w9WgXcQ", "/videos"]);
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
