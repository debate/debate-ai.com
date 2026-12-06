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
 * Tool-record collections, drill sets, judge decisions and sent speeches are
 * deliberately left out: they are byproducts of a tool, not documents a user
 * returns to edit, and each already has its own Manage list.
 *
 * @module lib/saved-data/saved-recent-work
 */

import type { getDBFromContext } from "@/lib/database/context";
import { listOwnSavedItems, type ItemKind, type SavedItem } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The kinds Recent work merges, in tie-break order (a doc before a flow saved the same instant). */
export const RECENT_WORK_KINDS = ["docs", "flows", "rounds", "practiceRounds"] as const satisfies readonly ItemKind[];
export type RecentWorkKind = (typeof RECENT_WORK_KINDS)[number];

/** Rows Recent work shows when the caller doesn't ask for a number. */
export const RECENT_WORK_DEFAULT_LIMIT = 8;

/** Most rows one request may ask for; the list is a shortcut, not a browser. */
export const RECENT_WORK_MAX_LIMIT = 25;

/** One row of Recent work: a {@link SavedItem} tagged with the kind it came from. */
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
 * `limit` rows. Ties on `updatedAt` keep {@link RECENT_WORK_KINDS} order, then
 * each kind's own order, so the result is deterministic.
 */
export function mergeRecentWork(lists: ReadonlyArray<readonly [RecentWorkKind, readonly SavedItem[]]>, limit: number): RecentWorkItem[] {
  const rank = (kind: RecentWorkKind) => RECENT_WORK_KINDS.indexOf(kind);
  const tagged = lists.flatMap(([kind, items]) => items.map((item, index) => ({ item: { ...item, kind }, index })));
  tagged.sort((a, b) => {
    const byTime = Date.parse(b.item.updatedAt) - Date.parse(a.item.updatedAt);
    if (byTime !== 0) return byTime;
    const byKind = rank(a.item.kind) - rank(b.item.kind);
    return byKind !== 0 ? byKind : a.index - b.index;
  });
  return tagged.slice(0, Math.max(0, limit)).map((t) => t.item);
}

/** The caller's newest documents, flows, rounds and practice debates, merged; at most `limit` rows. */
export async function listRecentSavedWork(db: AccountDB, userId: string, limit = RECENT_WORK_DEFAULT_LIMIT): Promise<RecentWorkItem[]> {
  const lists = await Promise.all(RECENT_WORK_KINDS.map(async (kind) => [kind, await listOwnSavedItems(db, userId, kind, limit, 0)] as const));
  return mergeRecentWork(lists, limit);
}
