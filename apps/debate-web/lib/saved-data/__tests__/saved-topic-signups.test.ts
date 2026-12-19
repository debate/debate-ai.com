/**
 * @fileoverview Export all's topic sign-ups and research squads: the caller's
 * sign-ups and the squads they are in or started, owner-scoped (no other
 * member's id ever read), against in-memory SQLite; the cap, the
 * missing-table fallback, the per-table export, the Practice Debates
 * download, and Restore skipping both with a reason.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { topicSignups, topicSquadMembers, topicSquads, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnPracticeDebates, exportOwnSqlTool, PRACTICE_DEBATES_PARTS } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSqlTools } from "../saved-data-restore";
import {
  exportOwnTopicBoardRows,
  exportOwnTopicSignupRows,
  exportOwnTopicSquadRows,
  isMissingTopicBoardTable,
  isTopicBoardKey,
  TOPIC_SIGNUPS_KEY,
  TOPIC_SQUADS_KEY,
} from "../saved-topic-signups";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const TOPIC = "Resolved: The United States should ban TikTok.";
const at = (minutesAgo: number) => new Date(Math.floor((NOW.getTime() - minutesAgo * 60_000) / 1000) * 1000);

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b"), row("c")]);
  return db;
}

const topicCols = { topicKey: "ban-tiktok", topicText: TOPIC, format: "pf", source: "nsda" };

async function seeded() {
  const db = await freshDb();
  await db.insert(topicSignups).values([
    { id: "s1", ...topicCols, userId: "a", role: "debate", side: "aff", note: "Mine", createdAt: at(60), updatedAt: at(30) },
    { id: "s2", ...topicCols, topicKey: "other", topicText: "Other topic", userId: "a", role: "research", createdAt: at(20), updatedAt: at(20) },
    { id: "x1", ...topicCols, userId: "b", note: "not yours", createdAt: at(10), updatedAt: at(10) },
  ]);
  await db.insert(topicSquads).values([
    // Started by a, a still in it.
    { id: "q1", ...topicCols, name: "Heg squad", about: "Impact work", creatorId: "a", createdAt: at(90) },
    // Started by b, a joined.
    { id: "q2", ...topicCols, name: "Privacy squad", about: "", creatorId: "b", createdAt: at(80) },
    // Started by a, a left (b still in it).
    { id: "q3", ...topicCols, name: "Econ squad", about: "Left it", creatorId: "a", createdAt: at(70) },
    // b's alone: never a's.
    { id: "q4", ...topicCols, name: "Secret squad", about: "not yours", creatorId: "b", createdAt: at(60) },
  ]);
  await db.insert(topicSquadMembers).values([
    { id: "m1", squadId: "q1", userId: "a", joinedAt: at(90) },
    { id: "m2", squadId: "q1", userId: "c", joinedAt: at(85) },
    { id: "m3", squadId: "q2", userId: "b", joinedAt: at(80) },
    { id: "m4", squadId: "q2", userId: "a", joinedAt: at(50) },
    { id: "m5", squadId: "q3", userId: "b", joinedAt: at(65) },
    { id: "m6", squadId: "q4", userId: "b", joinedAt: at(60) },
  ]);
  return db;
}

describe("isTopicBoardKey / isMissingTopicBoardTable", () => {
  it("accepts only the two board keys", () => {
    expect(isTopicBoardKey(TOPIC_SIGNUPS_KEY)).toBe(true);
    expect(isTopicBoardKey(TOPIC_SQUADS_KEY)).toBe(true);
    expect(isTopicBoardKey("topicNotes")).toBe(false);
    expect(isTopicBoardKey("")).toBe(false);
  });

  it("recognises a missing board table, also wrapped in a cause, and nothing else", () => {
    expect(isMissingTopicBoardTable(new Error("no such table: topic_signups"))).toBe(true);
    expect(isMissingTopicBoardTable({ message: "Failed query", cause: new Error('no such table: "topic_squad_members"') })).toBe(true);
    expect(isMissingTopicBoardTable(new Error("no such table: topic_notes"))).toBe(false);
    expect(isMissingTopicBoardTable(new Error("database is locked"))).toBe(false);
    expect(isMissingTopicBoardTable(null)).toBe(false);
  });
});

describe("topic sign-up rows", () => {
  it("exports only the caller's sign-ups, oldest first, without user_id", async () => {
    const { rows, truncated } = await exportOwnTopicSignupRows(await seeded(), "a", 100);
    expect(truncated).toBe(false);
    expect(rows.map((r) => r.id)).toEqual(["s1", "s2"]);
    expect(rows[0]).toEqual({
      id: "s1",
      ...topicCols,
      role: "debate",
      side: "aff",
      note: "Mine",
      createdAt: at(60).toISOString(),
      updatedAt: at(30).toISOString(),
    });
    expect(rows[0]).not.toHaveProperty("userId");
    expect(JSON.stringify(rows)).not.toContain("not yours");
  });

  it("caps the list and flags it", async () => {
    const { rows, truncated } = await exportOwnTopicSignupRows(await seeded(), "a", 1);
    expect(rows.map((r) => r.id)).toEqual(["s1"]);
    expect(truncated).toBe(true);
  });
});

describe("research squad rows", () => {
  it("lists squads the caller is in or started, never another member's id", async () => {
    const { rows, truncated } = await exportOwnTopicSquadRows(await seeded(), "a", 100);
    expect(truncated).toBe(false);
    expect(rows).toEqual([
      { id: "q1", ...topicCols, name: "Heg squad", about: "Impact work", startedByYou: true, member: true, joinedAt: at(90).toISOString(), createdAt: at(90).toISOString() },
      { id: "q2", ...topicCols, name: "Privacy squad", about: "", startedByYou: false, member: true, joinedAt: at(50).toISOString(), createdAt: at(80).toISOString() },
      { id: "q3", ...topicCols, name: "Econ squad", about: "Left it", startedByYou: true, member: false, joinedAt: null, createdAt: at(70).toISOString() },
    ]);
    const text = JSON.stringify(rows);
    expect(text).not.toContain("not yours");
    expect(text).not.toContain('"b"');
    expect(text).not.toContain('"c"');
  });

  it("caps the list and flags it", async () => {
    const { rows, truncated } = await exportOwnTopicSquadRows(await seeded(), "a", 2);
    expect(rows.map((r) => r.id)).toEqual(["q1", "q2"]);
    expect(truncated).toBe(true);
  });

  it("gives someone in no squad an empty list", async () => {
    const db = await seeded();
    await db.insert(user).values({ id: "d", name: "d", email: "d@example.com", createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
    expect(await exportOwnTopicBoardRows(db, "d", 100)).toEqual({ rows: { topicSignups: [], topicSquads: [] }, truncated: [] });
  });
});

describe("missing tables", () => {
  it("answers nothing saved when the board was never opened", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE topic_squad_members`);
    await db.run(sql`DROP TABLE topic_squads`);
    await db.run(sql`DROP TABLE topic_signups`);
    expect(await exportOwnTopicBoardRows(db, "a", 100)).toEqual({ rows: { topicSignups: [], topicSquads: [] }, truncated: [] });
  });

  it("rethrows any other error", async () => {
    const broken = {
      select: () => {
        throw new Error("database is locked");
      },
    } as unknown as Parameters<typeof exportOwnTopicSignupRows>[0];
    await expect(exportOwnTopicSignupRows(broken, "a", 10)).rejects.toThrow("database is locked");
  });
});

describe("Export all, the per-table export and the Practice Debates download", () => {
  it("puts both lists in Export all's moreSavedWork, flagging a cut-off list", async () => {
    const db = await seeded();
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(archive.moreSavedWork.topicSignups.map((r: { id: string }) => r.id)).toEqual(["s1", "s2"]);
    expect(archive.moreSavedWork.topicSquads.map((r: { id: string }) => r.id)).toEqual(["q1", "q2", "q3"]);
    expect(archive.moreSavedWorkTruncated).toEqual([]);
    const capped = JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 1)).body);
    expect(capped.moreSavedWorkTruncated).toEqual(expect.arrayContaining([TOPIC_SIGNUPS_KEY, TOPIC_SQUADS_KEY]));
  });

  it("serves each list on its own through exportOwnSqlTool, with an empty list when there is none", async () => {
    const signups = await exportOwnSqlTool(await seeded(), "a", TOPIC_SIGNUPS_KEY, NOW);
    expect(signups!.filename).toBe("moreSavedWork-topicsignups-2026-12-12.json");
    const body = JSON.parse(signups!.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "moreSavedWork", "moreSavedWorkTruncated"]);
    expect(Object.keys(body.moreSavedWork)).toEqual([TOPIC_SIGNUPS_KEY]);
    expect(body.moreSavedWork.topicSignups).toHaveLength(2);

    const squads = JSON.parse((await exportOwnSqlTool(await seeded(), "a", TOPIC_SQUADS_KEY, NOW, 1))!.body);
    expect(squads.moreSavedWork.topicSquads).toHaveLength(1);
    expect(squads.moreSavedWorkTruncated).toEqual([TOPIC_SQUADS_KEY]);

    const none = JSON.parse((await exportOwnSqlTool(await freshDb(), "a", TOPIC_SQUADS_KEY, NOW))!.body);
    expect(none.moreSavedWork).toEqual({ topicSquads: [] });
  });

  it("puts both lists in the Practice Debates download, identical to Export all's", async () => {
    expect(PRACTICE_DEBATES_PARTS).toEqual(expect.arrayContaining([TOPIC_SIGNUPS_KEY, TOPIC_SQUADS_KEY]));
    const db = await seeded();
    const own = JSON.parse((await exportOwnPracticeDebates(db, "a", NOW)).body);
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    for (const key of [TOPIC_SIGNUPS_KEY, TOPIC_SQUADS_KEY]) expect(own.moreSavedWork[key], key).toEqual(all.moreSavedWork[key]);
  });
});

describe("Restore", () => {
  it("skips both lists with a reason and leaves the live rows alone", async () => {
    const db = await seeded();
    const file = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    file.moreSavedWork.topicSignups[0].note = "changed";
    const parsed = parseRestoreFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const groups = parsed.moreSavedWork.filter((group) => isTopicBoardKey(group.key));
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", groups, NOW);
    expect(restored).toEqual({});
    const reason = "Restore doesn't bring these back; sign up or join a squad on the topic's board.";
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Topic sign-ups · 2 rows", reason },
      { kind: "moreSavedWork", title: "Research squads · 3 rows", reason },
    ]);
    expect((await exportOwnTopicSignupRows(db, "a", 10)).rows[0].note).toBe("Mine");
  });
});
