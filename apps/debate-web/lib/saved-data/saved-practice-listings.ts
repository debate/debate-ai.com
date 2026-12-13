/**
 * @fileoverview **Export all**'s practice-board listings: the caller's
 * Practice Partners profile (`practice_profiles`) and Judge Pool listing
 * (`judge_pool_listings`), both on Practice Debates.
 *
 * Each table holds at most one row per account (keyed on `user_id`), written
 * by the board's own routes, so neither is a `SAVED_SQL_TOOLS` record store:
 * there is no `client_id` / `data` JSON, nothing to page and nothing to list
 * one by one. Before this module neither left the account in any download,
 * although both are the user's own words (preferences, availability, judging
 * philosophy). They ride along under `moreSavedWork.practiceProfile` and
 * `moreSavedWork.judgePoolListing` in **Export all**, and the per-table export
 * (`?export=sql&key=<key>`) serves each on its own.
 *
 * The rows are exported as stored: JSON columns are parsed (a value that
 * isn't valid JSON is kept as its text), and past weekends stay in the
 * listing — the board hides them on read, the file keeps what was saved.
 * Judge hire requests (two accounts per row) have their own module,
 * `saved-judge-hires.ts`.
 *
 * Read-only: **Restore from export…** skips both keys with a reason (a
 * profile or listing is edited on the board, and restoring one would
 * overwrite what is live there).
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { eq } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { judgePoolListings, practiceProfiles } from "@/lib/database/schema";
import type { SavedItemExport } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The `moreSavedWork` key of the caller's Practice Partners profile. */
export const PRACTICE_PROFILE_KEY = "practiceProfile";

/** The `moreSavedWork` key of the caller's Judge Pool listing. */
export const JUDGE_POOL_LISTING_KEY = "judgePoolListing";

/** Every practice-board listing key, in the order Export all writes them. */
export const PRACTICE_LISTING_KEYS = [PRACTICE_PROFILE_KEY, JUDGE_POOL_LISTING_KEY] as const;
export type PracticeListingKey = (typeof PRACTICE_LISTING_KEYS)[number];

/** How Restore names each listing when it skips one. */
export const PRACTICE_LISTING_LABELS: Readonly<Record<PracticeListingKey, string>> = {
  [PRACTICE_PROFILE_KEY]: "Practice partner profile",
  [JUDGE_POOL_LISTING_KEY]: "Judge pool listing",
};

export const isPracticeListingKey = (key: string): key is PracticeListingKey => (PRACTICE_LISTING_KEYS as readonly string[]).includes(key);

/** Whether `error` says the listing's table doesn't exist on this database yet. */
export function isMissingPracticeListingTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?(practice_profiles|judge_pool_listings)/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** A JSON column's value: parsed when it is valid JSON, else the stored text. */
function parsedJson(value: string | null | undefined): unknown {
  if (value === null || value === undefined) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

const isoTime = (value: unknown): unknown => (value instanceof Date ? value.toISOString() : value);

async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingPracticeListingTable(error)) return empty;
    throw error;
  }
}

/** The caller's Practice Partners profile as an export row (no `user_id`), or `null` before they saved one. */
export async function exportOwnPracticeProfileRow(db: AccountDB, userId: string): Promise<Record<string, unknown> | null> {
  const [row] = await orEmpty(
    async () => await db.select().from(practiceProfiles).where(eq(practiceProfiles.userId, userId)).limit(1),
    [] as Array<typeof practiceProfiles.$inferSelect>,
  );
  if (!row) return null;
  return {
    asCompetitor: Boolean(row.asCompetitor),
    asJudge: Boolean(row.asJudge),
    preferences: parsedJson(row.preferences),
    updatedAt: isoTime(row.updatedAt),
  };
}

/** The caller's Judge Pool listing as an export row (no `user_id`, past weekends kept), or `null` before they saved one. */
export async function exportOwnJudgePoolListingRow(db: AccountDB, userId: string): Promise<Record<string, unknown> | null> {
  const [row] = await orEmpty(
    async () => await db.select().from(judgePoolListings).where(eq(judgePoolListings.userId, userId)).limit(1),
    [] as Array<typeof judgePoolListings.$inferSelect>,
  );
  if (!row) return null;
  return {
    active: Boolean(row.active),
    weekends: parsedJson(row.weekends),
    states: parsedJson(row.states),
    canTravel: Boolean(row.canTravel),
    formats: parsedJson(row.formats),
    philosophy: row.philosophy ?? "",
    updatedAt: isoTime(row.updatedAt),
  };
}

/**
 * Both listings as `moreSavedWork` lists: `[]` when the caller has none, else
 * a one-row list. Another user's rows are never read.
 */
export async function exportOwnPracticeListingRows(db: AccountDB, userId: string): Promise<Record<PracticeListingKey, Record<string, unknown>[]>> {
  const profile = await exportOwnPracticeProfileRow(db, userId);
  const listing = await exportOwnJudgePoolListingRow(db, userId);
  return {
    [PRACTICE_PROFILE_KEY]: profile ? [profile] : [],
    [JUDGE_POOL_LISTING_KEY]: listing ? [listing] : [],
  };
}

/**
 * One listing as a download for the per-table export (`?export=sql&key=<key>`),
 * in Export all's `moreSavedWork` shape with only that key. A caller with no
 * listing still gets a file, with an empty list.
 */
export async function exportOwnPracticeListing(db: AccountDB, userId: string, key: PracticeListingKey, now: Date): Promise<SavedItemExport> {
  const row = key === PRACTICE_PROFILE_KEY ? await exportOwnPracticeProfileRow(db, userId) : await exportOwnJudgePoolListingRow(db, userId);
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [key]: row ? [row] : [] }, moreSavedWorkTruncated: [] };
  return { filename: `moreSavedWork-${key.toLowerCase()}-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
