/**
 * @fileoverview **Export all**'s Practice Partners challenges: every
 * `practice_challenges` row the caller is in — as challenger, opponent or
 * judge — exactly as the Practice Debates board shows it to them.
 *
 * A challenge names up to three accounts, which is why it was left out of the
 * downloads so far. This module settles what of a row is the caller's by
 * holding the file to what the board already shows them
 * (`listChallengesFor` in `lib/practice-partners/queries.ts`), so a download
 * never reveals more than the page does:
 *
 * - `role` is the caller's seat; the other people appear by display name
 *   only — never an account id, email or picture.
 * - Until a challenge is accepted the match is anonymous on both sides, so the
 *   other debater reads as {@link ANONYMOUS_PRACTICE_PERSON}'s name, as on the
 *   board (declined and cancelled challenges stay anonymous).
 * - The webcam `room_id` is left out: it is a join code for a live room, not
 *   something the caller wrote, and a file that leaks would let anyone in.
 *
 * Rows are read a page at a time, oldest first, up to the per-kind cap, with
 * a `truncated` flag when more were left out. A database without the table
 * reads as nothing saved.
 *
 * Read-only: **Restore from export…** skips the list with a reason (a
 * challenge is a live agreement between people, made on the board).
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { asc, eq, inArray, or } from "drizzle-orm";
import { ANONYMOUS_PRACTICE_PERSON } from "@debate-ai/practice-rounds/src/practice-partners/types";
import type { getDBFromContext } from "@/lib/database/context";
import { practiceChallenges, user } from "@/lib/database/schema";
import type { SavedItemExport } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;
type ChallengeRow = typeof practiceChallenges.$inferSelect;

/** The `moreSavedWork` key of the caller's Practice Partners challenges. */
export const PRACTICE_CHALLENGES_KEY = "practiceChallenges";

/** How Restore names the list when it skips it. */
export const PRACTICE_CHALLENGES_LABEL = "Practice partner challenges";

/** Rows read per query. */
const PAGE_SIZE = 200;

/** The caller's seat on a challenge. */
export type PracticeChallengeRole = "challenger" | "opponent" | "judge";

/** One challenge as it appears in a download. */
export interface PracticeChallengeExportRow {
  id: string;
  role: PracticeChallengeRole;
  status: string;
  /** Display names, as the board shows them to the caller (`null` for an empty judge seat). */
  challenger: string;
  opponent: string;
  judge: string | null;
  judgeStatus: string | null;
  format: string;
  topic: string;
  message: string;
  proposedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Whether `error` says `practice_challenges` doesn't exist on this database yet. */
export function isMissingPracticeChallengesTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?practice_challenges\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const isoTime = (value: Date | null): string | null => (value instanceof Date ? value.toISOString() : null);

function roleOf(row: ChallengeRow, userId: string): PracticeChallengeRole {
  if (row.challengerId === userId) return "challenger";
  if (row.opponentId === userId) return "opponent";
  return "judge";
}

/** Display names for `ids`, in one query. Accounts that no longer exist are absent. */
async function loadNames(db: AccountDB, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows: Array<{ id: string; name: string }> = await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, unique));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/**
 * One row as the caller sees it on the board. `null` when either debater's
 * account is gone — the board drops those too.
 */
function toExportRow(row: ChallengeRow, userId: string, names: Map<string, string>): PracticeChallengeExportRow | null {
  const challenger = names.get(row.challengerId);
  const opponent = names.get(row.opponentId);
  if (challenger === undefined || opponent === undefined) return null;
  const hidden = row.status !== "accepted";
  const shown = (id: string, name: string) => (hidden && id !== userId ? ANONYMOUS_PRACTICE_PERSON.name : name);
  const judge = row.judgeId ? names.get(row.judgeId) ?? null : null;
  return {
    id: row.id,
    role: roleOf(row, userId),
    status: row.status,
    challenger: shown(row.challengerId, challenger),
    opponent: shown(row.opponentId, opponent),
    judge,
    judgeStatus: judge === null ? null : row.judgeStatus,
    format: row.format,
    topic: row.topic,
    message: row.message,
    proposedAt: isoTime(row.proposedAt),
    createdAt: isoTime(row.createdAt) ?? "",
    updatedAt: isoTime(row.updatedAt) ?? "",
  };
}

/**
 * Every challenge the caller is in, oldest first, up to `maxRows`, and
 * whether more were left out. Challenges between other people are never
 * read. A missing table answers an empty list.
 */
export async function exportOwnPracticeChallengeRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: PracticeChallengeExportRow[]; truncated: boolean }> {
  const mine = or(
    eq(practiceChallenges.challengerId, userId),
    eq(practiceChallenges.opponentId, userId),
    eq(practiceChallenges.judgeId, userId),
  );
  const raw: ChallengeRow[] = [];
  let truncated = false;
  try {
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const limit = Math.min(PAGE_SIZE, maxRows - raw.length + 1);
      if (limit <= 0) break;
      const page: ChallengeRow[] = await db
        .select()
        .from(practiceChallenges)
        .where(mine)
        .orderBy(asc(practiceChallenges.createdAt), asc(practiceChallenges.id))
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
    if (isMissingPracticeChallengesTable(error)) return { rows: [], truncated: false };
    throw error;
  }
  const names = await loadNames(
    db,
    raw.flatMap((row) => [row.challengerId, row.opponentId, ...(row.judgeId ? [row.judgeId] : [])]),
  );
  const rows = raw.map((row) => toExportRow(row, userId, names)).filter((row): row is PracticeChallengeExportRow => row !== null);
  return { rows, truncated };
}

/**
 * The list as a download for the per-table export
 * (`?export=sql&key=practiceChallenges`), in Export all's `moreSavedWork`
 * shape with only that key. A caller in no challenge still gets a file.
 */
export async function exportOwnPracticeChallenges(db: AccountDB, userId: string, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = await exportOwnPracticeChallengeRows(db, userId, maxRows);
  const file = {
    exportedAt: now.toISOString(),
    moreSavedWork: { [PRACTICE_CHALLENGES_KEY]: rows },
    moreSavedWorkTruncated: truncated ? [PRACTICE_CHALLENGES_KEY] : [],
  };
  return { filename: `moreSavedWork-practicechallenges-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
