/**
 * @fileoverview Settings → "Saved to your account" → **Recent work**: the
 * signed-in user's newest documents, flows, rounds and practice debates in one
 * list, newest first, so the work saved in SQL is one click from wherever the
 * user lands instead of four separate Manage lists away.
 *
 * Built on {@link listOwnSavedItems}: each of the four "work" kinds is read
 * with the same per-kind query (titles and open links only, never content),
 * capped at `limit` rows each, then merged by `updatedAt`. Reading `limit`
 * rows per kind is enough to fill a merged page of `limit` — no kind can
 * contribute more than `limit` rows to the newest `limit` overall.
 *
 * The newest-first list (no query) leaves out word-count rounds, drill sets,
 * judge decisions and sent speeches: they are byproducts of a tool, not
 * documents a user returns to edit, so they would crowd the homepage's
 * "Continue where you left off" strip. Tool-record collections are never
 * listed.
 *
 * An optional title search (`?q=`, {@link parseRecentWorkQuery}) narrows every
 * kind with the same match the per-kind lists use, so the Ctrl/Cmd-K palette
 * can find any saved item by title, not just the newest few. A search also
 * reaches those four byproduct kinds ({@link SAVED_WORK_SEARCH_KINDS}): since
 * Settings stopped listing saved work (#2542), the palette is the only place
 * a signed-in user can find one saved on another device by name.
 *
 * A search word found in a kind's chip label ("flow", "drills", "vs ai") is
 * met by every item of that kind ({@link kindSearchQuery}), so "aff flow"
 * finds flows titled "Aff", like the palette's own match over the newest few.
 *
 * @module lib/saved-data/saved-recent-work
 */

import type { getDBFromContext } from "@/lib/database/context";
import { listOwnSavedItems, titleQueryWords, type ItemKind, type SavedItem } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The kinds Recent work merges, in tie-break order (a doc before a flow saved the same instant). */
export const RECENT_WORK_KINDS = ["docs", "flows", "rounds", "practiceRounds"] as const satisfies readonly ItemKind[];

/**
 * The kinds a title search (`?q=`) reaches, in tie-break order: everything
 * {@link RECENT_WORK_KINDS} lists, then the tool byproducts that have a
 * per-item deep link. Their titles are derived from stored JSON, so
 * {@link listOwnSavedItems} reads the caller's rows of those kinds and
 * filters in memory.
 */
export const SAVED_WORK_SEARCH_KINDS = [...RECENT_WORK_KINDS, "wordCountRounds", "drills", "judgeDecisions", "speeches"] as const satisfies readonly ItemKind[];
export type RecentWorkKind = (typeof SAVED_WORK_SEARCH_KINDS)[number];

/**
 * Each kind's chip label, as the palette and the homepage strip show it.
 * Mirrors `recentKindLabel` in `@debate-ai/webview`
 * (`src/lib/ui/features/recent-work.ts`); a test keeps the two in step.
 */
export const SAVED_WORK_KIND_LABELS = {
  docs: "Doc",
  flows: "Flow",
  rounds: "Round",
  practiceRounds: "vs AI",
  wordCountRounds: "Word count",
  drills: "Drills",
  judgeDecisions: "Decision",
  speeches: "Sent speech",
} as const satisfies Record<RecentWorkKind, string>;

/**
 * The title search one kind is read with: `query`'s words
 * ({@link titleQueryWords}) minus those its chip label
 * ({@link SAVED_WORK_KIND_LABELS}) contains, since every item of that kind
 * meets them — the palette's `matchRecentWork` matches each word against the
 * title and the kind label together. "aff flow" reads flows by "aff" alone,
 * and "flow" alone reads the newest flows. Other kinds keep every word.
 */
export function kindSearchQuery(kind: RecentWorkKind, query: string): string {
  const label = SAVED_WORK_KIND_LABELS[kind].toLowerCase();
  return titleQueryWords(query)
    .filter((word) => !label.includes(word))
    .join(" ");
}

/** The kinds one request reads: every searchable kind for a non-blank `query`, otherwise the working-file kinds. */
export function recentWorkKindsFor(query: string): readonly RecentWorkKind[] {
  return query.trim() ? SAVED_WORK_SEARCH_KINDS : RECENT_WORK_KINDS;
}

/** Rows Recent work shows when the caller doesn't ask for a number. */
export const RECENT_WORK_DEFAULT_LIMIT = 8;

/** Most rows one request may ask for; the list is a shortcut, not a browser. */
export const RECENT_WORK_MAX_LIMIT = 25;

/** Longest title search `?q=` accepts; a title search, not a full-text query. */
export const RECENT_WORK_QUERY_MAX = 100;

/**
 * Parses the `?q=` of `GET /api/settings/saved-data/recent`: absent or blank
 * gives `""` (no filter); otherwise the trimmed text, or `null` (a 400) when it
 * is longer than {@link RECENT_WORK_QUERY_MAX} characters or holds a control
 * character.
 */
export function parseRecentWorkQuery(raw: string | null): string | null {
  const q = (raw ?? "").trim();
  if (q.length > RECENT_WORK_QUERY_MAX) return null;
  for (const ch of q) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return q;
}

/** One row of Recent work (or of a title search): a {@link SavedItem} tagged with the kind it came from. */
export interface RecentWorkItem extends SavedItem {
  kind: RecentWorkKind;
}

/**
 * Parses the `?limit=` of `GET /api/settings/saved-data/recent`: blank or
 * absent gives {@link RECENT_WORK_DEFAULT_LIMIT}; anything that isn't a whole
 * number from 1 to {@link RECENT_WORK_MAX_LIMIT} gives `null` (a 400).
 */
export function parseRecentWorkLimit(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return RECENT_WORK_DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= 1 && n <= RECENT_WORK_MAX_LIMIT ? n : null;
}

/**
 * Merges per-kind newest-first lists into one newest-first list of at most
 * `limit` rows. Ties on `updatedAt` keep {@link SAVED_WORK_SEARCH_KINDS} order
 * (the working-file kinds first), then each kind's own order, so the result is
 * deterministic.
 */
export function mergeRecentWork(lists: ReadonlyArray<readonly [RecentWorkKind, readonly SavedItem[]]>, limit: number): RecentWorkItem[] {
  const rank = (kind: RecentWorkKind) => SAVED_WORK_SEARCH_KINDS.indexOf(kind);
  const tagged = lists.flatMap(([kind, items]) => items.map((item, index) => ({ item: { ...item, kind }, index })));
  tagged.sort((a, b) => {
    const byTime = Date.parse(b.item.updatedAt) - Date.parse(a.item.updatedAt);
    if (byTime !== 0) return byTime;
    const byKind = rank(a.item.kind) - rank(b.item.kind);
    return byKind !== 0 ? byKind : a.index - b.index;
  });
  return tagged.slice(0, Math.max(0, limit)).map((t) => t.item);
}

/**
 * The caller's newest documents, flows, rounds and practice debates, merged; at
 * most `limit` rows. A non-blank `query` keeps only rows whose title contains it
 * (a practice debate matches on its topic or its opponent's name) and also
 * searches word-count rounds, drill sets, judge decisions and sent speeches. A
 * word in a kind's chip label counts as found for that kind ({@link kindSearchQuery}).
 */
export async function listRecentSavedWork(db: AccountDB, userId: string, limit = RECENT_WORK_DEFAULT_LIMIT, query = ""): Promise<RecentWorkItem[]> {
  const lists = await Promise.all(recentWorkKindsFor(query).map(async (kind) => [kind, await listOwnSavedItems(db, userId, kind, limit, 0, kindSearchQuery(kind, query))] as const));
  return mergeRecentWork(lists, limit);
}
