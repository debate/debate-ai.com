/**
 * @fileoverview Settings → More saved work → Topic board notes: titles and
 * board links, owner-scoped counts, Manage pages and exports against
 * in-memory SQLite, the missing-table fallback, and how Export all, the
 * per-table Export, the summary and Restore treat the notes.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { topicNotes, user } from "../../database/schema";
import { topicSignupHref } from "@debate-ai/rankings/src/topics/topic-signup-link";
import { loadOwnSavedData } from "../saved-data";
import { exportAllOwnSavedData, exportOwnSqlTool } from "../saved-data-items";
import { restoreOwnSqlTools } from "../saved-data-restore";
import {
  TOPIC_NOTE_TITLE_MAX,
  TOPIC_NOTES_KEY,
  TOPIC_NOTES_TOOL,
  countOwnTopicNotes,
  exportOwnTopicNote,
  exportOwnTopicNotes,
  isMissingTopicNotesTable,
  listOwnTopicNotesPage,
  topicNoteHref,
  topicNoteTitle,
} from "../saved-topic-notes";

const TOPIC = "Resolved: The United States federal government should substantially increase its investment in high-speed rail.";
const NOW = new Date("2026-12-05T12:00:00.000Z");

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

/** A database whose `topic_notes` table was never created (the board was never opened). */
async function dbWithoutNotesTable() {
  const db = await freshDb();
  await db.run(sql`DROP TABLE topic_notes`);
  return db;
}

const note = (id: string, userId: string, minutesAgo: number, extra: Partial<typeof topicNotes.$inferInsert> = {}) => ({
  id,
  topicKey: "k",
  topicText: TOPIC,
  format: "Policy",
  source: "2025-26 Policy",
  userId,
  kind: "evidence",
  title: `Note ${id}`,
  body: "",
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  ...extra,
});

describe("topicNoteTitle", () => {
  it("leads with the kind label and the note's title, then the resolution", () => {
    expect(topicNoteTitle({ kind: "argument", title: "Heg  decline", body: "x", url: null, topicText: "Tariffs" })).toBe("Argument: Heg decline · Tariffs");
  });

  it("falls back to the body, then the link, then the kind alone", () => {
    expect(topicNoteTitle({ kind: "question", title: " ", body: "Who funds\nit?", url: null, topicText: "T" })).toBe("Question: Who funds it? · T");
    expect(topicNoteTitle({ kind: "link", title: "", body: "", url: "https://example.com/a", topicText: "T" })).toBe("Link: https://example.com/a · T");
    expect(topicNoteTitle({ kind: "evidence", title: "", body: "", url: null, topicText: "" })).toBe("Evidence");
  });

  it("labels a kind the board no longer offers as a plain note", () => {
    expect(topicNoteTitle({ kind: "rumour", title: "Hm", body: "", url: null, topicText: "T" })).toBe("Note: Hm · T");
  });

  it("clips long titles", () => {
    const title = topicNoteTitle({ kind: "evidence", title: "x".repeat(300), body: "", url: null, topicText: TOPIC });
    expect(title).toHaveLength(TOPIC_NOTE_TITLE_MAX);
    expect(title.endsWith("…")).toBe(true);
  });
});

describe("topicNoteHref", () => {
  it("opens the note's board with its format and source, as every resolution list links it", () => {
    expect(topicNoteHref({ topicText: TOPIC, format: "Policy", source: "2025-26 Policy" })).toBe(topicSignupHref({ text: TOPIC, format: "Policy", source: "2025-26 Policy" }));
    expect(topicNoteHref({ topicText: "Tariffs", format: null, source: null })).toBe("/practice/debates?section=topics&topic=Tariffs");
  });

  it("falls back to the Topic Sign-ups tab for a blank resolution", () => {
    expect(topicNoteHref({ topicText: "  ", format: null, source: null })).toBe(TOPIC_NOTES_TOOL.href);
  });
});

describe("isMissingTopicNotesTable", () => {
  it("recognises SQLite's missing-table error, also when wrapped", () => {
    expect(isMissingTopicNotesTable(new Error("SQLITE_ERROR: no such table: topic_notes"))).toBe(true);
    expect(isMissingTopicNotesTable(new Error("Failed query", { cause: new Error("no such table: topic_notes") }))).toBe(true);
  });

  it("ignores other errors and other tables", () => {
    expect(isMissingTopicNotesTable(new Error("no such table: documents"))).toBe(false);
    expect(isMissingTopicNotesTable(new Error("database is locked"))).toBe(false);
    expect(isMissingTopicNotesTable(null)).toBe(false);
    expect(isMissingTopicNotesTable("no such table: topic_notes")).toBe(false);
  });
});

describe("reads against SQLite", () => {
  it("counts, lists and exports only the caller's notes, newest first in the list", async () => {
    const db = await freshDb();
    await db.insert(topicNotes).values([note("n1", "a", 30), note("n2", "a", 10), note("x1", "b", 5)]);

    expect(await countOwnTopicNotes(db, "a")).toBe(2);
    expect(await countOwnTopicNotes(db, "b")).toBe(1);

    const page = await listOwnTopicNotesPage(db, "a", 50);
    expect(page.deletable).toBe(false);
    expect(page.hasMore).toBe(false);
    expect(page.items.map((i) => i.id)).toEqual(["n2", "n1"]);
    expect(page.items[0]).toMatchObject({ title: `Evidence: Note n2 · ${TOPIC}`.slice(0, TOPIC_NOTE_TITLE_MAX - 1) + "…", href: topicNoteHref(note("n2", "a", 0)) });
    expect(page.items[0].updatedAt).toBe(new Date(NOW.getTime() - 10 * 60_000).toISOString());

    expect(await exportOwnTopicNote(db, "a", "x1")).toBeNull();
    expect(await exportOwnTopicNote(db, "a", "missing")).toBeNull();
    const one = await exportOwnTopicNote(db, "a", "n1", NOW);
    expect(one?.filename).toBe("moreSavedWork-topicnotes-n1.json");
    const file = JSON.parse(one!.body);
    expect(file.moreSavedWork.topicNotes).toHaveLength(1);
    expect(file.moreSavedWork.topicNotes[0]).toMatchObject({ id: "n1", title: "Note n1", topicText: TOPIC, kind: "evidence" });
    expect(file.moreSavedWork.topicNotes[0]).not.toHaveProperty("userId");
    expect(file.moreSavedWork.topicNotes[0].createdAt).toBe(new Date(NOW.getTime() - 30 * 60_000).toISOString());
  });

  it("pages the list and filters it by title", async () => {
    const db = await freshDb();
    await db.insert(topicNotes).values([
      note("n1", "a", 3, { title: "Heg good", topicText: "T" }),
      note("n2", "a", 2, { title: "Heg bad", topicText: "T" }),
      note("n3", "a", 1, { title: "Rail costs", topicText: "T" }),
    ]);
    const first = await listOwnTopicNotesPage(db, "a", 2);
    expect(first.items.map((i) => i.id)).toEqual(["n3", "n2"]);
    expect(first.hasMore).toBe(true);
    const second = await listOwnTopicNotesPage(db, "a", 2, 2);
    expect(second.items.map((i) => i.id)).toEqual(["n1"]);
    expect(second.hasMore).toBe(false);

    const heg = await listOwnTopicNotesPage(db, "a", 1, 0, " HEG ");
    expect(heg.items.map((i) => i.id)).toEqual(["n2"]);
    expect(heg.hasMore).toBe(true);
    expect((await listOwnTopicNotesPage(db, "b", 10, 0, "heg")).items).toEqual([]);
  });

  it("exports the notes oldest first and names the table when it hits the ceiling", async () => {
    const db = await freshDb();
    await db.insert(topicNotes).values([note("n1", "a", 3), note("n2", "a", 2), note("n3", "a", 1)]);
    const all = JSON.parse((await exportOwnTopicNotes(db, "a", NOW, 10)).body);
    expect(all.moreSavedWork.topicNotes.map((n: { id: string }) => n.id)).toEqual(["n1", "n2", "n3"]);
    expect(all.moreSavedWorkTruncated).toEqual([]);
    const capped = await exportOwnTopicNotes(db, "a", NOW, 2);
    expect(capped.filename).toBe("moreSavedWork-topicnotes-2026-12-05.json");
    const body = JSON.parse(capped.body);
    expect(body.moreSavedWork.topicNotes).toHaveLength(2);
    expect(body.moreSavedWorkTruncated).toEqual([TOPIC_NOTES_KEY]);
  });

  it("answers nothing saved, rather than failing, before the table exists", async () => {
    const db = await dbWithoutNotesTable();
    expect(await countOwnTopicNotes(db, "a")).toBe(0);
    expect(await listOwnTopicNotesPage(db, "a", 10)).toEqual({ items: [], hasMore: false, deletable: false });
    expect(await exportOwnTopicNote(db, "a", "n1")).toBeNull();
    expect(JSON.parse((await exportOwnTopicNotes(db, "a", NOW, 10)).body).moreSavedWork.topicNotes).toEqual([]);
    const summary = await loadOwnSavedData(db, "a");
    expect(summary.sqlTools.some((t) => t.key === TOPIC_NOTES_KEY)).toBe(false);
  });
});

describe("topic notes in Settings → Saved to your account", () => {
  it("shows the caller's notes under More saved work, not restorable, and counts them in the total", async () => {
    const db = await freshDb();
    await db.insert(topicNotes).values([note("n1", "a", 2), note("n2", "a", 1), note("x1", "b", 1)]);
    const summary = await loadOwnSavedData(db, "a");
    expect(summary.sqlTools).toContainEqual({ key: TOPIC_NOTES_KEY, label: "Topic board notes", href: "/practice/debates?section=topics", restorable: false, count: 2 });
    expect(summary.total).toBe(2);
    expect((await loadOwnSavedData(await freshDb(), "a")).sqlTools).toEqual([]);
  });

  it("puts them in Export all and the table's own Export", async () => {
    const db = await freshDb();
    await db.insert(topicNotes).values([note("n1", "a", 2), note("x1", "b", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(archive.moreSavedWork.topicNotes.map((n: { id: string }) => n.id)).toEqual(["n1"]);
    const own = await exportOwnSqlTool(db, "a", TOPIC_NOTES_KEY, NOW);
    expect(JSON.parse(own!.body).moreSavedWork.topicNotes.map((n: { id: string }) => n.id)).toEqual(["n1"]);
  });

  it("is skipped by Restore with a reason, leaving the account alone", async () => {
    const db = await freshDb();
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", [{ key: TOPIC_NOTES_KEY, rows: [{ id: "n1" }, { id: "n2" }] }], NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([{ kind: "moreSavedWork", title: "Topic board notes · 2 rows", reason: "Restore doesn't bring these back yet; they stay in the file." }]);
    expect(await countOwnTopicNotes(db, "a")).toBe(0);
  });
});
