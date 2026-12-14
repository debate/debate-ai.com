/**
 * @fileoverview Account-wide search over the caller's synced tool records
 * (`saved_tool_records`, every listable collection at once) by title — the
 * Ctrl/Cmd-K palette's **Tool data** group
 * (`GET /api/settings/saved-data/tools?q=`).
 *
 * Settings no longer mounts the per-collection Manage lists, so this is where
 * a signed-in user finds a judge profile, an opponent team profile, a
 * flashcard or a saved briefing by name. Titles and links come from the same
 * helpers as Manage (`toolRecordItemTitle`, `toolRecordItemHref` in
 * `saved-tool-record-items.ts`), so a row reads and opens the same way in both.
 *
 * @module lib/saved-data/saved-tool-record-search
 */

import { desc, eq } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { savedToolRecords } from "../database/schema";
import { UNLINKED_TOOL_COLLECTIONS } from "./saved-data";
import { titleMatchesQuery, titleQueryWords } from "./saved-data-items";
import { SQL_TOOL_SEARCH_SCAN_MAX } from "./saved-sql-tool-items";
import { findListableToolCollection, toolRecordItemHref, toolRecordItemTitle } from "./saved-tool-record-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** Rows a search returns when `limit` isn't given. */
export const TOOL_RECORD_SEARCH_DEFAULT_LIMIT = 8;

/** Most rows one search may return. */
export const TOOL_RECORD_SEARCH_MAX_LIMIT = 25;

/** Longest search text accepted, like the saved-work search. */
export const TOOL_RECORD_SEARCH_QUERY_MAX = 100;

/** One matching record: titles and links only, never its content. */
export interface ToolRecordSearchItem {
  /** The record's `saved_tool_records.collection` (`judgeProfiles`, `flashcards`…). */
  collection: string;
  /** The tool's catalog label ("Judge Profiles"), shown as the row's chip. */
  label: string;
  /** The row's id, as Manage and the per-record download use it. */
  id: number;
  title: string;
  updatedAt: string;
  /** The record's own page, else its tool's page; `null` when that page is gone. */
  href: string | null;
}

/**
 * `?limit=` as a whole number from 1 to {@link TOOL_RECORD_SEARCH_MAX_LIMIT};
 * missing gives {@link TOOL_RECORD_SEARCH_DEFAULT_LIMIT}, anything else `null`.
 */
export function parseToolRecordSearchLimit(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return TOOL_RECORD_SEARCH_DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw.trim())) return null;
  const limit = Number(raw.trim());
  return limit >= 1 && limit <= TOOL_RECORD_SEARCH_MAX_LIMIT ? limit : null;
}

/** `?q=` trimmed (missing reads as `""`), or `null` when longer than {@link TOOL_RECORD_SEARCH_QUERY_MAX}. */
export function parseToolRecordSearchQuery(raw: string | null): string | null {
  const query = (raw ?? "").trim();
  return query.length > TOOL_RECORD_SEARCH_QUERY_MAX ? null : query;
}

/**
 * The caller's newest tool records whose title — or title and tool label
 * together, so "judge smith" finds Smith's judge profile — contains every
 * word of `query` (case-insensitive, any order), newest first, at most
 * `limit`. A blank query returns `[]` (this is a search, not a list).
 *
 * Titles are read from each record's JSON, so the match runs in memory over
 * the caller's newest {@link SQL_TOOL_SEARCH_SCAN_MAX} rows across all
 * collections; older records are not searched. Collections that aren't in
 * the catalog or that Settings never lists (watch history) are skipped.
 * Another user's records are never read.
 */
export async function searchOwnToolRecords(
  db: AccountDB,
  userId: string,
  query: string,
  limit = TOOL_RECORD_SEARCH_DEFAULT_LIMIT,
): Promise<ToolRecordSearchItem[]> {
  if (titleQueryWords(query).length === 0 || limit < 1) return [];
  const rows: Array<{ id: number; collection: string; clientId: string; data: string; updatedAt: Date | null }> = await db
    .select({
      id: savedToolRecords.id,
      collection: savedToolRecords.collection,
      clientId: savedToolRecords.clientId,
      data: savedToolRecords.data,
      updatedAt: savedToolRecords.updatedAt,
    })
    .from(savedToolRecords)
    .where(eq(savedToolRecords.userId, userId))
    .orderBy(desc(savedToolRecords.updatedAt), desc(savedToolRecords.id))
    .limit(SQL_TOOL_SEARCH_SCAN_MAX);
  const items: ToolRecordSearchItem[] = [];
  for (const row of rows) {
    const collection = String(row.collection ?? "");
    const meta = findListableToolCollection(collection);
    if (!meta) continue;
    const data = String(row.data ?? "");
    const clientId = String(row.clientId ?? "");
    const title = toolRecordItemTitle(meta.label, data, clientId, collection);
    if (!titleMatchesQuery(`${title} ${meta.label}`, query)) continue;
    items.push({
      collection,
      label: meta.label,
      id: Number(row.id),
      title,
      updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
      href: UNLINKED_TOOL_COLLECTIONS.has(collection) ? null : toolRecordItemHref(collection, meta.href, data, clientId),
    });
    if (items.length >= limit) break;
  }
  return items;
}
