/**
 * @fileoverview Settings → "More saved work" → **Topic board notes**: the
 * research notes a user added to topic boards (`topic_notes`, Practice Debates
 * → Topic Sign-ups), counted, listed one by one and exported under their
 * account.
 *
 * `topic_notes` isn't one of the `SAVED_SQL_TOOLS` record stores: its rows
 * have a text `id`, no `client_id` / `data` JSON and no `updated_at` (a note
 * is never edited), and the table is created on first use of the board
 * (`ensureTopicSignupTables`), not at bootstrap. So it gets its own reads
 * here, and every read answers "nothing saved" when the table doesn't exist
 * yet rather than failing the whole Settings section.
 *
 * Read-only from Settings: a note is deleted on its board (Delete on your own
 * note). **Restore from export…** doesn't write notes back yet; the export
 * file keeps them.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { and, asc, count, desc, eq } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { topicNotes, type TopicNoteRow } from "@/lib/database/schema";
import { TOPIC_NOTE_KIND_LABELS, type TopicNoteKind } from "@debate-ai/practice-rounds/src/topic-signups/types";
import { TOPIC_SIGNUP_PATH, topicSignupHref } from "@debate-ai/rankings/src/topics/topic-signup-link";
import type { SavedItem, SavedItemExport, SavedItemsPage } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** A Manage-list page of notes: the other lists' shape, with the note's own text id. */
export type TopicNotesPage = Omit<SavedItemsPage, "items"> & { items: Array<Omit<SavedItem, "id"> & { id: string }> };

/** The key topic notes use in "More saved work", its Manage route and the export's `moreSavedWork`. */
export const TOPIC_NOTES_KEY = "topicNotes";

/** How Settings lists topic notes: label and the page that holds the boards. */
export const TOPIC_NOTES_TOOL = {
  key: TOPIC_NOTES_KEY,
  label: "Topic board notes",
  href: `${TOPIC_SIGNUP_PATH}?section=topics`,
} as const;

/** Longest list title for a note; longer text is clipped with "…" (matches `SQL_TOOL_TITLE_MAX`). */
export const TOPIC_NOTE_TITLE_MAX = 80;

/** Most notes one Manage search reads; titles are built from several columns, so the filter runs in memory. */
export const TOPIC_NOTE_SEARCH_SCAN_MAX = 2000;

/** Whether `error` says `topic_notes` hasn't been created yet (the board was never opened on this database). */
export function isMissingTopicNotesTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?topic_notes/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Runs a read, answering `empty` when the table doesn't exist yet; any other error is rethrown. */
async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingTopicNotesTable(error)) return empty;
    throw error;
  }
}

const oneLine = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

const clip = (value: string): string => (value.length > TOPIC_NOTE_TITLE_MAX ? `${value.slice(0, TOPIC_NOTE_TITLE_MAX - 1).trimEnd()}…` : value);

/** The board's label for a note kind, or "Note" for a kind the board no longer offers. */
function kindLabel(kind: string): string {
  return Object.hasOwn(TOPIC_NOTE_KIND_LABELS, kind) ? TOPIC_NOTE_KIND_LABELS[kind as TopicNoteKind] : "Note";
}

/**
 * Title for one note: its kind, then its title (or the start of its body, or
 * its link), then the resolution it was added to — "Evidence: Heg decline ·
 * Resolved: The USFG should…". Clipped to {@link TOPIC_NOTE_TITLE_MAX}.
 */
export function topicNoteTitle(note: Pick<TopicNoteRow, "kind" | "title" | "body" | "url" | "topicText">): string {
  const what = oneLine(note.title) || oneLine(note.body) || oneLine(note.url);
  const head = what ? `${kindLabel(note.kind)}: ${what}` : kindLabel(note.kind);
  const topic = oneLine(note.topicText);
  return clip(topic ? `${head} · ${topic}` : head);
}

/** Where a note opens: its topic's board, with the format and source it was added under. */
export function topicNoteHref(note: Pick<TopicNoteRow, "topicText" | "format" | "source">): string {
  const text = oneLine(note.topicText);
  if (!text) return TOPIC_NOTES_TOOL.href;
  return topicSignupHref({ text, format: note.format || undefined, source: note.source || undefined });
}

/** A note as it appears in an export: every column but `user_id`, timestamps as ISO strings. */
export function topicNoteExportRow(note: TopicNoteRow): Record<string, unknown> {
  const { userId: _userId, createdAt, ...rest } = note;
  return { ...rest, createdAt: createdAt instanceof Date ? createdAt.toISOString() : createdAt };
}

/** How many topic-board notes `userId` has added; 0 when the table doesn't exist yet. */
export async function countOwnTopicNotes(db: AccountDB, userId: string): Promise<number> {
  return orEmpty(async () => {
    const [row] = await db.select({ value: count() }).from(topicNotes).where(eq(topicNotes.userId, userId));
    return Number(row?.value ?? 0);
  }, 0);
}

/**
 * One newest-first page of the caller's notes for the Manage list, in the
 * shape of the other More saved work lists (`{ items, hasMore, deletable:
 * false }`). Each item's `id` is the note's own (text) id and its link opens
 * the note's board. A non-blank `query` keeps notes whose title contains it,
 * scanning the newest {@link TOPIC_NOTE_SEARCH_SCAN_MAX}. Another user's
 * notes are never read.
 */
export async function listOwnTopicNotesPage(db: AccountDB, userId: string, limit: number, offset = 0, query = ""): Promise<TopicNotesPage> {
  const q = query.trim().toLowerCase();
  const rows = await orEmpty(async () => {
    const base = db.select().from(topicNotes).where(eq(topicNotes.userId, userId)).orderBy(desc(topicNotes.createdAt), desc(topicNotes.id));
    return (q ? await base.limit(TOPIC_NOTE_SEARCH_SCAN_MAX) : await base.limit(limit + 1).offset(offset)) as TopicNoteRow[];
  }, [] as TopicNoteRow[]);
  const items = rows
    .map((row) => ({
      id: row.id,
      title: topicNoteTitle(row),
      updatedAt: (row.createdAt instanceof Date ? row.createdAt : new Date(0)).toISOString(),
      href: topicNoteHref(row),
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
}

/** The caller's notes, oldest first, up to `maxRows`; `truncated` says whether more were left out. */
export async function exportOwnTopicNoteRows(db: AccountDB, userId: string, maxRows: number): Promise<{ rows: Record<string, unknown>[]; truncated: boolean }> {
  const rows = await orEmpty(
    async () =>
      (await db
        .select()
        .from(topicNotes)
        .where(eq(topicNotes.userId, userId))
        .orderBy(asc(topicNotes.createdAt), asc(topicNotes.id))
        .limit(maxRows + 1)) as TopicNoteRow[],
    [] as TopicNoteRow[],
  );
  return { rows: rows.slice(0, maxRows).map(topicNoteExportRow), truncated: rows.length > maxRows };
}

/**
 * Every one of the caller's notes as a download for the **Export** link on the
 * Topic board notes row, in the shape of Export all's `moreSavedWork`
 * (`{ exportedAt, moreSavedWork: { topicNotes: [...] }, moreSavedWorkTruncated }`).
 */
export async function exportOwnTopicNotes(db: AccountDB, userId: string, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = await exportOwnTopicNoteRows(db, userId, maxRows);
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [TOPIC_NOTES_KEY]: rows }, moreSavedWorkTruncated: truncated ? [TOPIC_NOTES_KEY] : [] };
  return { filename: `moreSavedWork-topicnotes-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** One of the caller's notes as a download, same shape; `null` when it doesn't exist or isn't theirs. */
export async function exportOwnTopicNote(db: AccountDB, userId: string, id: string, now = new Date()): Promise<SavedItemExport | null> {
  const [row] = await orEmpty(
    async () => (await db.select().from(topicNotes).where(and(eq(topicNotes.userId, userId), eq(topicNotes.id, id))).limit(1)) as TopicNoteRow[],
    [] as TopicNoteRow[],
  );
  if (!row) return null;
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [TOPIC_NOTES_KEY]: [topicNoteExportRow(row)] }, moreSavedWorkTruncated: [] };
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  return { filename: `moreSavedWork-topicnotes-${slug}.json`, body: JSON.stringify(file, null, 2) };
}
