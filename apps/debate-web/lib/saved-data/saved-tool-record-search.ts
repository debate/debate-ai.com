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

import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { TOOL_RECORD_COLLECTIONS } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import type { getDBFromContext } from "@/lib/database/context";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { savedToolRecords } from "../database/schema";
import { UNLINKED_TOOL_COLLECTIONS } from "./saved-data";
import { STORED_AS_TYPED, titleContains, titleMatchesQuery, titleQueryWords } from "./saved-data-items";
import { SQL_TOOL_SEARCH_SCAN_MAX } from "./saved-sql-tool-items";
import {
  findListableToolCollection,
  toolRecordItemHref,
  toolRecordItemTitle,
  toolRecordStoredTitle,
  TOOL_RECORD_TITLE_VERSION,
  UNLISTED_TOOL_COLLECTIONS,
} from "./saved-tool-record-items";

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

/** Every catalog label, lowercased and joined: a search word inside it may be met by the label rather than the record. */
const TOOL_LABEL_TEXT = TOOL_RECORD_COLLECTIONS.map((collection) => collection.label.toLowerCase()).join(" \n ");

/**
 * The words of a tool-data search that SQL may require in a record's stored
 * JSON or `client_id` when scanning past the newest
 * {@link SQL_TOOL_SEARCH_SCAN_MAX} records. A word is left out when a tool's
 * label could supply it ("judge" in "Judge Profiles") or when it isn't
 * written verbatim in stored JSON (a quote, backslash or non-ASCII character
 * such as the title separator `·`). `[]` means SQL can't narrow the read.
 */
export function toolRecordRowWords(query: string): string[] {
  return titleQueryWords(query).filter((word) => STORED_AS_TYPED.test(word) && !TOOL_LABEL_TEXT.includes(word));
}

/** Printable ASCII: the only text SQLite's `LIKE` matches case-insensitively. */
const LIKE_FOLDS_CASE = /^[\x20-\x7e]+$/;

/**
 * The words of a tool-data search that SQL may require in a record's stored
 * `title` (written on sync, see `toolRecordStoredTitle`) when scanning past
 * the newest {@link SQL_TOOL_SEARCH_SCAN_MAX} records. Unlike
 * {@link toolRecordRowWords} this keeps words only a title builder writes — a
 * judge's "4 rounds", a team's "3-1", a quote — and leaves out only words a
 * tool's label could supply and non-ASCII words (the `·` separator, "café"),
 * which `LIKE` can't match case-insensitively. `[]` means SQL can't narrow.
 */
export function toolRecordTitleWords(query: string): string[] {
  return titleQueryWords(query).filter((word) => LIKE_FOLDS_CASE.test(word) && !TOOL_LABEL_TEXT.includes(word));
}

/**
 * SQL narrowing for the older-record pass, or `undefined` when no word
 * qualifies. A row with a stored title must hold every
 * {@link toolRecordTitleWords} word in that title; a row synced before the
 * column existed (`title IS NULL`) must hold every {@link toolRecordRowWords}
 * word in its JSON or `client_id`, as before. The row words are a subset of
 * the title words, so when there are no title words there is no filter.
 */
export function toolRecordRowFilter(query: string): SQL | undefined {
  const titledClause = toolRecordTitledFilter(query);
  if (!titledClause) return undefined;
  const untitled = titleContains([savedToolRecords.data, savedToolRecords.clientId], toolRecordRowWords(query).join(" "));
  return untitled ? or(titledClause, and(isNull(savedToolRecords.title), untitled)) : titledClause;
}

/**
 * SQL narrowing over stored titles alone: a titled row holding every
 * {@link toolRecordTitleWords} word in its `title`, or `undefined` when no
 * word qualifies. Once no listable row is untitled or stale (see
 * {@link searchOwnToolRecords}) this is the whole SQL side of a search.
 */
export function toolRecordTitledFilter(query: string): SQL | undefined {
  const titled = titleContains(savedToolRecords.title, toolRecordTitleWords(query).join(" "));
  return titled ? and(isNotNull(savedToolRecords.title), titled) : undefined;
}

/**
 * Untitled or stale rows one backfill pass titles. The update binds three
 * values per row (`CASE id WHEN ? THEN ?` and the `IN` list) plus the user id
 * (the title version is inlined), and D1 allows 100 bound parameters per
 * statement (`lib/database/bound-params.ts`).
 */
export const TOOL_RECORD_TITLE_BACKFILL_BATCH = 30;

/** A string as an SQL literal. Inlined rather than bound: the collection list alone would use most of D1's 100 parameters. */
const literal = (text: string): SQL => sql.raw(`'${text.replace(/'/g, "''")}'`);

/** Collections a stored title is written for (every catalog entry Settings lists), as an inlined `IN` list. */
const TITLED_COLLECTIONS_SQL = sql.join(
  TOOL_RECORD_COLLECTIONS.filter((collection) => !UNLISTED_TOOL_COLLECTIONS.has(collection.key)).map((collection) =>
    literal(collection.key),
  ),
  sql`, `,
);

/**
 * A row whose stored title the backfill (re)writes: no title yet, or one
 * written by a title builder older than {@link TOOL_RECORD_TITLE_VERSION}
 * (a titled row with no `title_version` was written by version 1). The
 * version is inlined, not bound, to keep the update's parameters for rows.
 */
const STALE_TITLE_SQL = sql`(${savedToolRecords.title} is null or coalesce(${savedToolRecords.titleVersion}, 1) < ${sql.raw(String(TOOL_RECORD_TITLE_VERSION))})`;

/**
 * Writes the stored `title` (`toolRecordStoredTitle`) and `title_version`
 * ({@link TOOL_RECORD_TITLE_VERSION}) for up to `batch` of the caller's rows
 * that have no title yet (synced before the column existed) or whose title an
 * older title builder wrote — untitled rows first, since nothing but their
 * JSON can narrow a search to them, then the oldest first, since those are
 * the rows past the newest-records scan that Tool data search narrows on
 * `title`. Only listable collections are picked, so rows that never get a
 * title (watch history, collections not in the catalog) can't hold the batch
 * up. One read and at most one write; the write keeps `updated_at` (it isn't
 * an edit) and skips any row a sync brought up to date in between.
 *
 * @returns How many rows were titled; `0` once the caller has none left.
 */
export async function backfillToolRecordTitles(
  db: AccountDB,
  userId: string,
  batch = TOOL_RECORD_TITLE_BACKFILL_BATCH,
): Promise<number> {
  return (await runTitleBackfill(db, userId, batch)).titled;
}

/** One {@link backfillToolRecordTitles} pass, also reporting whether it left no untitled or stale listable row. */
async function runTitleBackfill(
  db: AccountDB,
  userId: string,
  batch = TOOL_RECORD_TITLE_BACKFILL_BATCH,
): Promise<{ titled: number; complete: boolean }> {
  const size = Math.min(Math.max(0, Math.floor(batch)), TOOL_RECORD_TITLE_BACKFILL_BATCH);
  if (size < 1) return { titled: 0, complete: false };
  const rows: Array<{ id: number; collection: string; clientId: string; data: string }> = await db
    .select({ id: savedToolRecords.id, collection: savedToolRecords.collection, clientId: savedToolRecords.clientId, data: savedToolRecords.data })
    .from(savedToolRecords)
    .where(
      and(
        eq(savedToolRecords.userId, userId),
        STALE_TITLE_SQL,
        sql`${savedToolRecords.collection} in (${TITLED_COLLECTIONS_SQL})`,
      ),
    )
    .orderBy(asc(isNotNull(savedToolRecords.title)), asc(savedToolRecords.updatedAt), asc(savedToolRecords.id))
    .limit(size);
  const titled = rows.flatMap((row) => {
    const title = toolRecordStoredTitle(String(row.collection ?? ""), String(row.data ?? ""), String(row.clientId ?? ""));
    return title === null ? [] : [{ id: Number(row.id), title }];
  });
  // A short read holds every row still to title; titling all of it leaves none.
  const complete = rows.length < size && titled.length === rows.length;
  if (titled.length === 0) return { titled: 0, complete };
  const cases = sql.join(
    titled.map((row) => sql`when ${row.id} then ${row.title}`),
    sql` `,
  );
  await db
    .update(savedToolRecords)
    .set({ title: sql`case ${savedToolRecords.id} ${cases} end`, titleVersion: sql.raw(String(TOOL_RECORD_TITLE_VERSION)) })
    .where(
      and(
        eq(savedToolRecords.userId, userId),
        STALE_TITLE_SQL,
        inArray(
          savedToolRecords.id,
          titled.map((row) => row.id),
        ),
      ),
    );
  return { titled: titled.length, complete };
}

export type ToolRecordRow = { id: number; collection: string; clientId: string; data: string; updatedAt: Date | null };

const TOOL_RECORD_COLUMNS = {
  id: savedToolRecords.id,
  collection: savedToolRecords.collection,
  clientId: savedToolRecords.clientId,
  data: savedToolRecords.data,
  updatedAt: savedToolRecords.updatedAt,
};

/** The row as a search item when it is listable and its title (or title and label) holds every word, else `null`. */
function matchToolRecord(row: ToolRecordRow, query: string): ToolRecordSearchItem | null {
  const collection = String(row.collection ?? "");
  const meta = findListableToolCollection(collection);
  if (!meta) return null;
  const data = String(row.data ?? "");
  const clientId = String(row.clientId ?? "");
  const title = toolRecordItemTitle(meta.label, data, clientId, collection);
  if (!titleMatchesQuery(`${title} ${meta.label}`, query)) return null;
  return {
    collection,
    label: meta.label,
    id: Number(row.id),
    title,
    updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
    href: UNLINKED_TOOL_COLLECTIONS.has(collection) ? null : toolRecordItemHref(collection, meta.href, data, clientId),
  };
}

/**
 * The caller's newest tool records whose title — or title and tool label
 * together, so "judge smith" finds Smith's judge profile — contains every
 * word of `query` (case-insensitive, any order), newest first, at most
 * `limit`. A blank query returns `[]` (this is a search, not a list).
 *
 * Titles are built from each record's JSON and matched in memory; SQL only
 * narrows which rows are read. When the query has a word SQL can require in a
 * stored `title` ({@link toolRecordTitleWords}), the search first titles a
 * batch of the caller's untitled or stale rows
 * ({@link backfillToolRecordTitles}, untitled then oldest first; a failure is
 * ignored). If that pass left none behind, every listable row carries a
 * current title — and every write keeps it in step with `data` — so one read
 * of the newest {@link SQL_TOOL_SEARCH_SCAN_MAX} rows whose title holds those
 * words ({@link toolRecordTitledFilter}) is the whole search.
 *
 * Otherwise (rows still to title, a failed backfill, or no such word) the
 * match runs over the caller's newest {@link SQL_TOOL_SEARCH_SCAN_MAX} rows
 * across all collections. When that leaves fewer than `limit` matches and the
 * caller has more rows, a second read reaches older records, skips the ones
 * already read and titles the rest the same way. SQL keeps rows whose stored
 * `title` holds each word of {@link toolRecordTitleWords}, or — for rows
 * synced before that column existed — whose JSON or `client_id` holds each
 * word of {@link toolRecordRowWords}. A titled older record is therefore
 * found by any ASCII word of its title or label, counts and "more" included;
 * an untitled one only by words written in the record itself or its label.
 * An account synced before the column — or before a title-builder change —
 * gains current stored titles a batch per search until the single read takes
 * over.
 * Collections that aren't in the catalog or that Settings never lists (watch
 * history) are skipped. Another user's records are never read.
 */
export async function searchOwnToolRecords(
  db: AccountDB,
  userId: string,
  query: string,
  limit = TOOL_RECORD_SEARCH_DEFAULT_LIMIT,
): Promise<ToolRecordSearchItem[]> {
  if (titleQueryWords(query).length === 0 || limit < 1) return [];
  const titledFilter = toolRecordTitledFilter(query);
  let complete = false;
  if (titledFilter) {
    try {
      // `title` and `title_version` are newer than the table; a database the migration hasn't reached gets it here.
      await ensureTableColumns(db, savedToolRecords);
      complete = (await runTitleBackfill(db, userId)).complete;
    } catch {
      // Best effort: untitled rows still match on their JSON in the two-pass search below.
    }
  }
  if (titledFilter && complete) {
    // Every listable row carries a current title, and every write keeps it in step with `data`,
    // so the newest matching titles hold every match the newest-records scan could find.
    const rows: ToolRecordRow[] = await db
      .select(TOOL_RECORD_COLUMNS)
      .from(savedToolRecords)
      .where(and(eq(savedToolRecords.userId, userId), titledFilter))
      .orderBy(desc(savedToolRecords.updatedAt), desc(savedToolRecords.id))
      .limit(SQL_TOOL_SEARCH_SCAN_MAX);
    return collectMatches(rows, query, limit, []);
  }
  const newest: ToolRecordRow[] = await db
    .select(TOOL_RECORD_COLUMNS)
    .from(savedToolRecords)
    .where(eq(savedToolRecords.userId, userId))
    .orderBy(desc(savedToolRecords.updatedAt), desc(savedToolRecords.id))
    .limit(SQL_TOOL_SEARCH_SCAN_MAX);
  const items = collectMatches(newest, query, limit, []);
  const rowFilter = toolRecordRowFilter(query);
  if (items.length >= limit || newest.length < SQL_TOOL_SEARCH_SCAN_MAX || !rowFilter) return items;
  // Every newest row sorts at or before every row it left out, so rows from this
  // narrower read that weren't already scanned come after the matches above.
  const seen = new Set(newest.map((row) => Number(row.id)));
  const older: ToolRecordRow[] = await db
    .select(TOOL_RECORD_COLUMNS)
    .from(savedToolRecords)
    .where(and(eq(savedToolRecords.userId, userId), rowFilter))
    .orderBy(desc(savedToolRecords.updatedAt), desc(savedToolRecords.id))
    .limit(SQL_TOOL_SEARCH_SCAN_MAX);
  return collectMatches(
    older.filter((row) => !seen.has(Number(row.id))),
    query,
    limit,
    items,
  );
}

/** Rows {@link listRecentOwnToolRecords} returns when `limit` isn't given (the palette asks for fewer). */
export const RECENT_TOOL_RECORDS_DEFAULT_LIMIT = 4;

/**
 * The caller's most recently saved tool records — the palette's empty-box
 * **Tool data** group (`GET /api/settings/saved-data/tools?recent=1`), newest
 * first, at most `limit`, titled and linked exactly like a search hit. One
 * read, narrowed in SQL to the collections Settings lists (watch history and
 * collections not in the catalog never come back, so they can't crowd the
 * list out); stored JSON is titled in memory, so no backfill is needed.
 * Another user's records are never read.
 *
 * The list is spread across tools: SQL ranks each collection's rows newest
 * first (`row_number() over (partition by collection …)`) and takes every
 * tool's newest record before any tool's second, so one tool that syncs often
 * can't fill every slot. Rows of the same rank go newest first; the picked
 * rows are then shown newest first ({@link sortNewestFirst}).
 */
export async function listRecentOwnToolRecords(
  db: AccountDB,
  userId: string,
  limit = RECENT_TOOL_RECORDS_DEFAULT_LIMIT,
): Promise<ToolRecordSearchItem[]> {
  const size = Math.min(Math.max(0, Math.floor(limit)), TOOL_RECORD_SEARCH_MAX_LIMIT);
  if (size < 1) return [];
  const ranked = db
    .select({
      ...TOOL_RECORD_COLUMNS,
      toolRank: sql<number>`row_number() over (partition by ${savedToolRecords.collection} order by ${savedToolRecords.updatedAt} desc, ${savedToolRecords.id} desc)`.as(
        "tool_rank",
      ),
    })
    .from(savedToolRecords)
    .where(and(eq(savedToolRecords.userId, userId), sql`${savedToolRecords.collection} in (${TITLED_COLLECTIONS_SQL})`))
    .as("ranked_tool_records");
  const rows: ToolRecordRow[] = await db
    .select({
      id: ranked.id,
      collection: ranked.collection,
      clientId: ranked.clientId,
      data: ranked.data,
      updatedAt: ranked.updatedAt,
    })
    .from(ranked)
    .orderBy(asc(ranked.toolRank), desc(ranked.updatedAt), desc(ranked.id))
    .limit(size);
  // A blank query matches every listable row, so this only titles and links them.
  return collectMatches(sortNewestFirst(rows), "", size, []);
}

/** Epoch milliseconds of a row's `updatedAt`; a missing or unreadable time sorts last. */
function updatedAtMs(row: ToolRecordRow): number {
  const ms = row.updatedAt instanceof Date ? row.updatedAt.getTime() : Number.NaN;
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

/** `rows` newest first by `updatedAt`, then by `id` (higher first), as the other reads order them. */
export function sortNewestFirst(rows: readonly ToolRecordRow[]): ToolRecordRow[] {
  return [...rows].sort((a, b) => {
    const byTime = updatedAtMs(b) - updatedAtMs(a);
    if (byTime !== 0 && !Number.isNaN(byTime)) return byTime;
    return Number(b.id) - Number(a.id);
  });
}

/** Appends `rows`' matches to `items`, in order, until it holds `limit`. */
function collectMatches(rows: readonly ToolRecordRow[], query: string, limit: number, items: ToolRecordSearchItem[]): ToolRecordSearchItem[] {
  for (const row of rows) {
    if (items.length >= limit) break;
    const item = matchToolRecord(row, query);
    if (item) items.push(item);
  }
  return items;
}
