/**
 * @fileoverview **Export all**'s Judge Pool hire requests: every
 * `judge_hire_requests` row the caller is in — as the organizer who sent it or
 * the judge who received it — exactly as the Judge Pool shows it to them.
 *
 * A hire request names two accounts, which is why it was left out of the
 * downloads so far. This module settles what of a row is the caller's the way
 * the practice challenges export did: the file holds what the Judge Pool
 * already shows both people (`listHiresFor` in `lib/judge-pool/queries.ts`),
 * so a download never reveals more than the page does:
 *
 * - `role` is the caller's side; both people appear by display name only —
 *   never an account id, email or picture. The pool lists judges by name and
 *   a request is a message between the two, so neither side is anonymous.
 * - A person whose account is gone reads as {@link DELETED_ACCOUNT_NAME}, as
 *   on the page.
 * - Tournament, weekend, offer, message, status and dates are written by one
 *   side for the other; both already see all of them.
 *
 * Rows are read a page at a time, oldest first, up to the per-kind cap, with
 * a `truncated` flag when more were left out. A database without the table
 * reads as nothing saved.
 *
 * Read-only: **Restore from export…** skips the list with a reason (a hire
 * request is a live offer between two people, sent and answered in the Judge
 * Pool).
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { asc, eq, inArray, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { judgeHireRequests, user } from "@/lib/database/schema";
import type { SavedItemExport } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;
type HireRow = typeof judgeHireRequests.$inferSelect;

/** The `moreSavedWork` key of the caller's Judge Pool hire requests. */
export const JUDGE_HIRE_REQUESTS_KEY = "judgeHireRequests";

/** How Restore names the list when it skips it. */
export const JUDGE_HIRE_REQUESTS_LABEL = "Judge hire requests";

/** The name the Judge Pool shows for a person whose account was deleted. */
export const DELETED_ACCOUNT_NAME = "Deleted account";

/** Rows read per query. */
const PAGE_SIZE = 200;

/** The caller's side of a hire request. */
export type JudgeHireRole = "organizer" | "judge";

/** One hire request as it appears in a download. */
export interface JudgeHireExportRow {
  id: string;
  role: JudgeHireRole;
  status: string;
  /** Display names, as the Judge Pool shows them. */
  organizer: string;
  judge: string;
  tournamentName: string;
  /** Saturday ISO key of the weekend. */
  weekend: string;
  offer: string;
  message: string;
  createdAt: string;
  updatedAt: string;
}

/** Whether `error` says `judge_hire_requests` doesn't exist on this database yet. */
export function isMissingJudgeHireTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?judge_hire_requests\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const isoTime = (value: Date | null): string => (value instanceof Date ? value.toISOString() : "");

/** Display names for `ids`, in one query. Accounts that no longer exist are absent. */
async function loadNames(db: AccountDB, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows: Array<{ id: string; name: string }> = await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, unique));
  return new Map(rows.map((row) => [row.id, row.name]));
}

function toExportRow(row: HireRow, userId: string, names: Map<string, string>): JudgeHireExportRow {
  return {
    id: row.id,
    role: row.organizerId === userId ? "organizer" : "judge",
    status: row.status,
    organizer: names.get(row.organizerId) ?? DELETED_ACCOUNT_NAME,
    judge: names.get(row.judgeId) ?? DELETED_ACCOUNT_NAME,
    tournamentName: row.tournamentName,
    weekend: row.weekend,
    offer: row.offer,
    message: row.message,
    createdAt: isoTime(row.createdAt),
    updatedAt: isoTime(row.updatedAt),
  };
}

/**
 * Every hire request the caller sent or received, oldest first, up to
 * `maxRows`, and whether more were left out. Requests between other people
 * are never read. A missing table answers an empty list.
 */
export async function exportOwnJudgeHireRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: JudgeHireExportRow[]; truncated: boolean }> {
  const mine = or(eq(judgeHireRequests.organizerId, userId), eq(judgeHireRequests.judgeId, userId));
  const raw: HireRow[] = [];
  let truncated = false;
  try {
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const limit = Math.min(PAGE_SIZE, maxRows - raw.length + 1);
      if (limit <= 0) break;
      const page: HireRow[] = await db
        .select()
        .from(judgeHireRequests)
        .where(mine)
        .orderBy(asc(judgeHireRequests.createdAt), asc(judgeHireRequests.id))
        .limit(limit)
        .offset(offset);
      for (const row of page) {
        if (raw.length >= maxRows) {
          truncated = true;
          break;
        }
        raw.push(row);
      }
      if (truncated || page.length < limit) break;
    }
  } catch (error) {
    if (isMissingJudgeHireTable(error)) return { rows: [], truncated: false };
    throw error;
  }
  const names = await loadNames(db, raw.flatMap((row) => [row.organizerId, row.judgeId]));
  return { rows: raw.map((row) => toExportRow(row, userId, names)), truncated };
}

/**
 * The list as a download for the per-table export
 * (`?export=sql&key=judgeHireRequests`), in Export all's `moreSavedWork`
 * shape with only that key. A caller with no hire requests still gets a file.
 */
export async function exportOwnJudgeHires(db: AccountDB, userId: string, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = await exportOwnJudgeHireRows(db, userId, maxRows);
  const file = {
    exportedAt: now.toISOString(),
    moreSavedWork: { [JUDGE_HIRE_REQUESTS_KEY]: rows },
    moreSavedWorkTruncated: truncated ? [JUDGE_HIRE_REQUESTS_KEY] : [],
  };
  return { filename: `moreSavedWork-judgehirerequests-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
