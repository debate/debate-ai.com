/**
 * @fileoverview Settings → "Tool data" → **Manage**: the records of one synced
 * tool collection (`saved_tool_records` rows under one `collection`, see
 * `TOOL_RECORD_COLLECTIONS` in `@debate-ai/research-evidence`), listed one by
 * one with a title read from each record's stored JSON, and one record as a
 * download that **Restore from export…** reads back.
 *
 * Read-only on purpose, like "More saved work": every collection is a
 * localStorage store its tool mirrors to the account, so a delete from
 * Settings would come back from any device that still holds the record. They
 * are removed in the tool itself.
 *
 * @module lib/saved-data/saved-tool-record-items
 */

import { and, desc, eq } from "drizzle-orm";
import { findToolRecordCollection } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import type { getDBFromContext } from "@/lib/database/context";
import { savedToolRecords } from "../database/schema";
import { UNLINKED_TOOL_COLLECTIONS } from "./saved-data";
import { MAX_ITEMS, type SavedItemExport, type SavedItemsPage } from "./saved-data-items";
import { SQL_TOOL_SEARCH_SCAN_MAX, SQL_TOOL_TITLE_MAX } from "./saved-sql-tool-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/**
 * Collections Settings never lists one by one. Watch history is history, not
 * work, and is already left out of the Tool data counts (`saved-data.ts`).
 */
export const UNLISTED_TOOL_COLLECTIONS: ReadonlySet<string> = new Set(["debateVideoWatchHistory"]);

/**
 * Fields read, in order, for a record's title. The collections are ~90
 * different tool stores with no shared title field, so the first non-blank
 * string among the names tools use for "what this is" wins.
 */
export const TOOL_RECORD_TITLE_FIELDS = [
  "title",
  "name",
  "label",
  "topic",
  "resolution",
  "question",
  "front",
  "text",
  "summary",
  "teamName",
  "judgeName",
  "opponentName",
  "tournamentName",
] as const;

/** The collection's catalog entry when Settings may list it one by one, else `undefined`. */
export function findListableToolCollection(collection: string) {
  if (UNLISTED_TOOL_COLLECTIONS.has(collection)) return undefined;
  return findToolRecordCollection(collection);
}

const clip = (value: string): string => (value.length > SQL_TOOL_TITLE_MAX ? `${value.slice(0, SQL_TOOL_TITLE_MAX - 1).trimEnd()}…` : value);

/** Collapses whitespace and strips tags, since some tools store editor HTML. */
const plain = (value: unknown): string =>
  typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";

/**
 * Title for one synced record: the first of {@link TOOL_RECORD_TITLE_FIELDS}
 * that holds text, clipped to {@link SQL_TOOL_TITLE_MAX}. A record with none of
 * them (or malformed JSON) falls back to the tool's label and the record's own
 * id ("Pinned Debates · d-12"), so every row gets a title and two rows never
 * look alike for lack of one.
 */
export function toolRecordItemTitle(label: string, rawData: string, clientId: string): string {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(rawData);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    data = {};
  }
  for (const field of TOOL_RECORD_TITLE_FIELDS) {
    const value = plain(data[field]);
    if (value) return clip(value);
  }
  const id = clientId.trim();
  return clip(id ? `${label} · ${id}` : label);
}

/**
 * One newest-first page of the caller's records in the synced tool collection
 * `collection` (titles only, never content), in the same shape as the other
 * Manage lists: `{ items, hasMore, deletable: false }`. Each item opens the
 * tool's page (the collection's catalog `href`, or no link when that page is
 * gone — {@link UNLINKED_TOOL_COLLECTIONS}). A non-blank `query` keeps only
 * records whose title contains it; titles are read from JSON, so a search
 * scans the newest {@link SQL_TOOL_SEARCH_SCAN_MAX} records. Returns `null`
 * for a collection not in the catalog, or one in
 * {@link UNLISTED_TOOL_COLLECTIONS}. Another user's records are never read.
 */
export async function listOwnToolRecordItemsPage(
  db: AccountDB,
  userId: string,
  collection: string,
  limit = MAX_ITEMS,
  offset = 0,
  query = "",
): Promise<SavedItemsPage | null> {
  const meta = findListableToolCollection(collection);
  if (!meta) return null;
  const q = query.trim().toLowerCase();
  const base = db
    .select({ id: savedToolRecords.id, clientId: savedToolRecords.clientId, data: savedToolRecords.data, updatedAt: savedToolRecords.updatedAt })
    .from(savedToolRecords)
    .where(and(eq(savedToolRecords.userId, userId), eq(savedToolRecords.collection, collection)))
    .orderBy(desc(savedToolRecords.updatedAt), desc(savedToolRecords.id));
  const rows: Array<{ id: number; clientId: string; data: string; updatedAt: Date | null }> = q
    ? await base.limit(SQL_TOOL_SEARCH_SCAN_MAX)
    : await base.limit(limit + 1).offset(offset);
  const href = UNLINKED_TOOL_COLLECTIONS.has(collection) ? null : meta.href;
  const items = rows
    .map((row) => ({
      id: Number(row.id),
      title: toolRecordItemTitle(meta.label, String(row.data ?? ""), String(row.clientId ?? "")),
      updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
      href,
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
}

const parseRecord = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

/**
 * One of the caller's synced records as a download, in the shape of
 * **Export all**'s tool data (`{ exportedAt, toolRecords: { <collection>: [record] }, toolRecordsTruncated: false }`),
 * so **Restore from export…** reads it back unchanged. `null` when the
 * collection isn't listable, or the row doesn't exist, isn't theirs or
 * belongs to another collection.
 */
export async function exportOwnToolRecordItem(db: AccountDB, userId: string, collection: string, id: number, now = new Date()): Promise<SavedItemExport | null> {
  if (!findListableToolCollection(collection)) return null;
  const [row] = await db
    .select({ data: savedToolRecords.data })
    .from(savedToolRecords)
    .where(and(eq(savedToolRecords.userId, userId), eq(savedToolRecords.collection, collection), eq(savedToolRecords.id, id)))
    .limit(1);
  if (!row) return null;
  const file = { exportedAt: now.toISOString(), toolRecords: { [collection]: [parseRecord(row.data)] }, toolRecordsTruncated: false };
  return { filename: `toolRecords-${collection.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id}.json`, body: JSON.stringify(file, null, 2) };
}
