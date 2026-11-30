/**
 * @fileoverview B-tree indexes behind the card search's non-text sorts.
 *
 * Text matching goes through the FTS5 inverted index (`card-fts.ts`). The
 * other half of a search is ordering: the page opens on the newest cards
 * (`ORDER BY id DESC`, a rowid walk), "Recent & Popular" orders by
 * `year, duplicate_count, id` and "Most read" orders by `duplicate_count`.
 * Without an index on those columns D1 sorts the whole `debate_cards` table on
 * every such request — and "Recent & Popular" is the default sort, so an
 * unindexed one means the card search answers every visit with an empty,
 * timed-out page.
 *
 * There is no tracked migration folder for the app, so these are created by
 * {@link ensureCardSortIndexes} from the weekly cron and the admin
 * search-index route — never from a search request, because building an index
 * over a large corpus holds the database for the length of the build.
 *
 * @module lib/search/card-search-indexes
 */

import { sql } from "drizzle-orm";

/**
 * Statements creating the sort indexes. Each is idempotent.
 *
 * The column order and direction match `buildCardSearchOrderBy` exactly: SQLite
 * can only walk an index in the requested order when the index's own order is
 * the same (or exactly reversed), and a mismatched direction falls back to a
 * temp B-tree sort of every matching row.
 */
export const CARD_SORT_INDEX_STATEMENTS = [
  // `buildRecentCardOrderBy` is a bare rowid walk, but the index keeps
  // "newest imported" cheap for the admin routes that still say
  // `imported_at DESC, id DESC`.
  "CREATE INDEX IF NOT EXISTS idx_debate_cards_imported_at ON debate_cards(imported_at, id)",
  // "Recent & Popular": `ORDER BY year DESC, duplicate_count DESC, id DESC`.
  // A plain (ASC) index is walked backwards for the all-DESC order, so it
  // needs no DESC columns. This is the default sort, so it is the one that
  // decides whether the card search works at all.
  "CREATE INDEX IF NOT EXISTS idx_debate_cards_recent_popular ON debate_cards(year, duplicate_count, id)",
  // "Most read": `ORDER BY duplicate_count DESC, id ASC`. Mixed directions
  // cannot be served by a plain index, so `duplicate_count` is declared DESC.
  "CREATE INDEX IF NOT EXISTS idx_debate_cards_read_count ON debate_cards(duplicate_count DESC, id ASC)",
  // The author filter: `cite COLLATE NOCASE` in a range (`authorCondition`),
  // and the author suggestions' prefix scan, both read this in order.
  "CREATE INDEX IF NOT EXISTS idx_debate_cards_cite_nocase ON debate_cards(cite COLLATE NOCASE)",
] as const;

type RawDB = { run(query: ReturnType<typeof sql.raw>): Promise<unknown> };

/** Creates the card sort indexes that are missing. Safe to call repeatedly. */
export async function ensureCardSortIndexes(db: unknown): Promise<void> {
  for (const statement of CARD_SORT_INDEX_STATEMENTS) await (db as RawDB).run(sql.raw(statement));
  resetCardSortIndexMemo();
}

/** The "Recent & Popular" index (`year, duplicate_count, id`). */
export const RECENT_POPULAR_INDEX = "idx_debate_cards_recent_popular";
/** The "Most read" index (`duplicate_count DESC, id ASC`). */
export const READ_COUNT_INDEX = "idx_debate_cards_read_count";
/** A plain `duplicate_count` index: "Most read" can walk it and sort only each tie group. */
export const DUPLICATE_COUNT_INDEX = "idx_debate_cards_duplicate_count";
/** The author filter's `cite COLLATE NOCASE` index. */
export const CITE_NOCASE_INDEX = "idx_debate_cards_cite_nocase";

/** The sort and filter indexes the card search wants; see {@link missingCardSortIndexes}. */
export const WANTED_CARD_INDEXES = [RECENT_POPULAR_INDEX, READ_COUNT_INDEX, CITE_NOCASE_INDEX] as const;

/** How long an isolate trusts the index list when every wanted index exists. */
const INDEXES_READY_TTL_MS = 60 * 60 * 1000;
/** How long it trusts a list with an index missing, so a finished build is noticed soon. */
const INDEXES_MISSING_TTL_MS = 5 * 60 * 1000;
/** How long it trusts an empty answer after the lookup itself failed. */
const INDEXES_FAILED_TTL_MS = 30 * 1000;

let indexMemo: { names: Promise<ReadonlySet<string>>; expires: number } | undefined;
let warnedMissing = false;

type AllDB = { all(query: ReturnType<typeof sql>): Promise<unknown> };

function rowsOf(result: unknown): Array<{ name?: unknown }> {
  if (Array.isArray(result)) return result as Array<{ name?: unknown }>;
  return ((result as { results?: unknown[]; rows?: unknown[] })?.results ??
    (result as { rows?: unknown[] })?.rows ??
    []) as Array<{ name?: unknown }>;
}

/**
 * The names of the indexes that exist on `debate_cards`, memoized per isolate.
 *
 * Production's database grew past the size where `CREATE INDEX` over the whole
 * table finishes inside D1's limits, so the sort indexes above can be missing
 * even after the cron ran. A search that orders by a missing index makes D1
 * sort every card — tens of seconds of work that carries on after the route
 * stops waiting, overloads the database, and turns every other route's queries
 * (session lookups included) into `503`s. The search reads this list to pick
 * an order and a filter plan the existing indexes can serve.
 *
 * A failed lookup answers an empty set (every wanted index treated as
 * missing, so the search picks its cheapest plans) and is retried shortly.
 */
export function cardSortIndexes(db: unknown, now = Date.now()): Promise<ReadonlySet<string>> {
  if (indexMemo && indexMemo.expires > now) return indexMemo.names;
  const memo: { names: Promise<ReadonlySet<string>>; expires: number } = {
    names: Promise.resolve(new Set<string>()),
    expires: Number.POSITIVE_INFINITY,
  };
  memo.names = (async () => {
    try {
      const rows = rowsOf(
        await (db as AllDB).all(
          sql`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'debate_cards'`,
        ),
      );
      const found = new Set(rows.map((row) => String(row.name)));
      const missing = WANTED_CARD_INDEXES.filter((name) => !found.has(name));
      memo.expires = now + (missing.length === 0 ? INDEXES_READY_TTL_MS : INDEXES_MISSING_TTL_MS);
      if (missing.length > 0 && !warnedMissing) {
        warnedMissing = true;
        console.warn(
          `Card search: missing index(es) ${missing.join(", ")} on debate_cards; using fallback plans. ` +
            "Build them with the statements in lib/search/card-search-indexes.ts.",
        );
      }
      return found;
    } catch {
      memo.expires = now + INDEXES_FAILED_TTL_MS;
      return new Set<string>();
    }
  })();
  indexMemo = memo;
  return memo.names;
}

/** The wanted indexes that do not exist, for the admin status. */
export async function missingCardSortIndexes(db: unknown): Promise<string[]> {
  const names = await cardSortIndexes(db);
  return WANTED_CARD_INDEXES.filter((name) => !names.has(name));
}

/** Forgets the memoized index list (after building indexes, and between tests). */
export function resetCardSortIndexMemo(): void {
  indexMemo = undefined;
  warnedMissing = false;
}
