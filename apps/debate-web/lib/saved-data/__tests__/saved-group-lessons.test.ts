/**
 * @fileoverview Export all's Group Lessons: sessions the caller hosts or
 * joined, only their own messages, the join code only for the host, the
 * missing-table fallback, truncation, and how Export all, the per-table
 * Export and Restore treat the list.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { groupWatchMessages, groupWatchSessionMembers, groupWatchSessions, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnSqlTool } from "../saved-data-items";
import { restoreOwnSqlTools } from "../saved-data-restore";
import {
  GROUP_LESSONS_KEY,
  GROUP_LESSONS_RESTORE_REASON,
  exportOwnGroupLessonRows,
  exportOwnGroupLessons,
  groupLessonExportRow,
  isMissingGroupWatchTable,
} from "../saved-group-lessons";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const T0 = Date.parse("2026-12-01T10:00:00.000Z");

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b"), row("c")]);
  return db;
}

type SessionInsert = typeof groupWatchSessions.$inferInsert;

const session = (id: string, hostUserId: string, minutes: number, extra: Partial<SessionInsert> = {}): SessionInsert => ({
  id,
  hostUserId,
  hostName: `Host ${hostUserId}`,
  organizationId: "org-1",
  joinCode: `J${id.toUpperCase()}`,
  title: `Lesson ${id}`,
  videoId: "abcdefghijk",
  videoTitle: "TOC Finals",
  videoKind: "round",
  status: "scheduled",
  scheduledDate: "2026-12-21",
  scheduledTime: "18:30",
  positionSeconds: 42,
  createdAt: T0 + minutes * 60_000,
  updatedAt: T0 + minutes * 60_000 + 1,
  ...extra,
});

const join = (sessionId: string, userId: string, at = T0 + 5_000) => ({ sessionId, userId, displayName: `Name ${userId}`, joinedAt: at });

describe("group lesson export rows", () => {
  const row = session("s1", "a", 0) as schema.GroupWatchSessionRow;

  it("gives the host the join code, and a joiner never", () => {
    expect(groupLessonExportRow(row, "a")).toMatchObject({ hostedByYou: true, joinCode: "JS1", hostName: "Host a" });
    const joiner = groupLessonExportRow(row, "b", { joinedAt: T0 + 5_000, memberCount: 2 });
    expect(joiner).toMatchObject({ hostedByYou: false, joinedAt: new Date(T0 + 5_000).toISOString(), memberCount: 2 });
    expect(joiner).not.toHaveProperty("joinCode");
  });

  it("never carries account or organization ids", () => {
    const out = groupLessonExportRow(row, "b");
    expect(out).not.toHaveProperty("hostUserId");
    expect(out).not.toHaveProperty("organizationId");
    expect(JSON.stringify(out)).not.toContain("org-1");
  });

  it("reads timestamps as ISO, blank when unset, and falls back for unknown kinds and statuses", () => {
    const odd = { ...row, videoKind: "podcast", status: "paused", scheduledDate: null, scheduledTime: null, createdAt: 0 } as schema.GroupWatchSessionRow;
    expect(groupLessonExportRow(odd, "a")).toMatchObject({ videoKind: "lecture", status: "scheduled", scheduledDate: "", scheduledTime: "", createdAt: "", joinedAt: "", memberCount: 0, yourMessages: [] });
    expect(groupLessonExportRow(row, "a").createdAt).toBe(new Date(T0).toISOString());
  });
});

describe("group lesson reads", () => {
  it("lists sessions the caller hosts or joined, oldest first, never other people's", async () => {
    const db = await freshDb();
    await db.insert(groupWatchSessions).values([session("hosted", "a", 2), session("joined", "b", 1), session("theirs", "b", 3)]);
    await db.insert(groupWatchSessionMembers).values([join("joined", "a"), join("joined", "c"), join("theirs", "c"), join("hosted", "b")]);
    const { rows, truncated } = await exportOwnGroupLessonRows(db, "a", 10);
    expect(rows.map((r) => r.id)).toEqual(["joined", "hosted"]);
    expect(truncated).toBe(false);
    expect(rows[0]).toMatchObject({ hostedByYou: false, memberCount: 2, joinedAt: new Date(T0 + 5_000).toISOString() });
    expect(rows[0]).not.toHaveProperty("joinCode");
    expect(rows[1]).toMatchObject({ hostedByYou: true, joinCode: "JHOSTED", memberCount: 1, joinedAt: "" });
  });

  it("keeps only the caller's own messages, in order, and no one else's", async () => {
    const db = await freshDb();
    await db.insert(groupWatchSessions).values([session("s1", "b", 0)]);
    await db.insert(groupWatchSessionMembers).values([join("s1", "a")]);
    await db.insert(groupWatchMessages).values([
      { sessionId: "s1", userId: "a", displayName: "A", body: "Second", createdAt: T0 + 20_000 },
      { sessionId: "s1", userId: "b", displayName: "B", body: "Host says hi", createdAt: T0 + 15_000 },
      { sessionId: "s1", userId: "a", displayName: "A", body: "First", createdAt: T0 + 10_000 },
    ]);
    const { rows } = await exportOwnGroupLessonRows(db, "a", 10);
    expect(rows[0].yourMessages).toEqual([
      { body: "First", createdAt: new Date(T0 + 10_000).toISOString() },
      { body: "Second", createdAt: new Date(T0 + 20_000).toISOString() },
    ]);
    expect(JSON.stringify(rows)).not.toContain("Host says hi");
    expect(JSON.stringify(rows)).not.toContain("Name a");
  });

  it("stops at the cap and says it left some out", async () => {
    const db = await freshDb();
    await db.insert(groupWatchSessions).values([session("s1", "a", 1), session("s2", "a", 2), session("s3", "a", 3)]);
    const capped = await exportOwnGroupLessonRows(db, "a", 2);
    expect(capped.rows.map((r) => r.id)).toEqual(["s1", "s2"]);
    expect(capped.truncated).toBe(true);
    const file = JSON.parse((await exportOwnGroupLessons(db, "a", NOW, 2)).body);
    expect(file.moreSavedWorkTruncated).toEqual([GROUP_LESSONS_KEY]);
  });

  it("reads member counts and messages for more sessions than one IN list holds", async () => {
    const db = await freshDb();
    const many = Array.from({ length: 95 }, (_, i) => session(`s${String(i).padStart(3, "0")}`, "a", i));
    for (let i = 0; i < many.length; i += 20) await db.insert(groupWatchSessions).values(many.slice(i, i + 20));
    await db.insert(groupWatchSessionMembers).values([join("s094", "b")]);
    await db.insert(groupWatchMessages).values({ sessionId: "s094", userId: "a", displayName: "A", body: "Late", createdAt: T0 });
    const { rows } = await exportOwnGroupLessonRows(db, "a", 200);
    expect(rows).toHaveLength(95);
    expect(rows[94]).toMatchObject({ id: "s094", memberCount: 1, yourMessages: [{ body: "Late" }] });
  });

  it("recognises the missing-table error, including wrapped in a cause, and nothing else", () => {
    expect(isMissingGroupWatchTable(new Error("SQLITE_ERROR: no such table: group_watch_sessions"))).toBe(true);
    expect(isMissingGroupWatchTable(new Error("Failed query", { cause: new Error("no such table: group_watch_session_members") }))).toBe(true);
    expect(isMissingGroupWatchTable(new Error("no such table: rebuttal_drills"))).toBe(false);
    expect(isMissingGroupWatchTable("no such table: group_watch_sessions")).toBe(false);
  });

  it("answers nothing saved, rather than failing, before the tables exist", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE group_watch_messages`);
    await db.run(sql`DROP TABLE group_watch_session_members`);
    await db.run(sql`DROP TABLE group_watch_sessions`);
    expect(await exportOwnGroupLessonRows(db, "a", 10)).toEqual({ rows: [], truncated: false });
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(archive.moreSavedWork.groupLessons).toEqual([]);
  });
});

describe("group lessons in the account downloads and Restore", () => {
  it("puts them in Export all and the table's own Export", async () => {
    const db = await freshDb();
    await db.insert(groupWatchSessions).values([session("s1", "a", 1), session("x1", "b", 2)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(archive.moreSavedWork.groupLessons.map((r: { id: string }) => r.id)).toEqual(["s1"]);
    expect(archive.moreSavedWorkTruncated).toEqual([]);
    const own = await exportOwnSqlTool(db, "a", GROUP_LESSONS_KEY, NOW);
    expect(own!.filename).toBe("moreSavedWork-grouplessons-2026-12-20.json");
    expect(JSON.parse(own!.body).moreSavedWork.groupLessons.map((r: { id: string }) => r.id)).toEqual(["s1"]);
  });

  it("is skipped by Restore with a reason, leaving the account alone", async () => {
    const db = await freshDb();
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", [{ key: GROUP_LESSONS_KEY, rows: [{ id: "s1" }, { id: "s2" }] }], NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([{ kind: "moreSavedWork", title: "Group lessons · 2 rows", reason: GROUP_LESSONS_RESTORE_REASON }]);
    expect((await exportOwnGroupLessonRows(db, "a", 10)).rows).toEqual([]);
  });
});
