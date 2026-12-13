/**
 * @fileoverview **Export all**'s Rebuttal Redos: every `rebuttal_redos` row the
 * caller is in — as the judge who wrote it or the debater it was assigned to —
 * exactly as the Rebuttal Redos board shows it to them.
 *
 * A redo names two people, and its debater is found by the email written on
 * the round before they may have an account, which is why it was left out of
 * the downloads so far. This module settles what of a row is the caller's the
 * way the judge hire requests export did: the file holds what the board
 * already shows that person (`loadRedoBoard` in `lib/rebuttal-redos/store.ts`),
 * so a download never reveals more than the page does:
 *
 * - As the **judge**: every redo they wrote, in every status (drafts and
 *   skipped ones included), as on their Judging list.
 * - As the **debater**: only redos the judge sent (`assigned`, `submitted`,
 *   `reviewed`) — never a draft the judge hasn't sent or one they skipped,
 *   which the board hides from the debater. A redo is the debater's when its
 *   `student_id` is theirs, or when it isn't claimed yet and its email is the
 *   caller's (the board claims those on its next read; the export only reads,
 *   it never claims).
 * - Both people appear by display name only — never an account id or email.
 *   A debater without an account reads as the board names them (the part of
 *   the round's email before the `@`); a judge whose account is gone reads as
 *   {@link DELETED_ACCOUNT_NAME}.
 * - The round key (which embeds the judge's account id) and the recording's
 *   storage key are left out; `hasAudio` says whether a recording exists.
 * - Instructions, the debater's outline, feedback, rating, dates and the fiat
 *   points the redo paid are written by one side for the other; both see them.
 *
 * Rows are read a page at a time, oldest first, up to the per-kind cap, with
 * a `truncated` flag when more were left out. A database without the table
 * reads as nothing saved.
 *
 * Read-only: **Restore from export…** skips the list with a reason (a redo is
 * assigned, turned in and reviewed on the board).
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { and, asc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { rebuttalRedos, user, type RebuttalRedoRow } from "@/lib/database/schema";
import { fiatPointsFor } from "@debate-ai/practice-rounds/src/rebuttal-redos/rules";
import { isRedoStatus } from "@debate-ai/practice-rounds/src/rebuttal-redos/validation";
import type { RedoStatus } from "@debate-ai/practice-rounds/src/rebuttal-redos/types";
import type { SavedItemExport } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The `moreSavedWork` key of the caller's Rebuttal Redos. */
export const REBUTTAL_REDOS_KEY = "rebuttalRedos";

/** How Restore names the list when it skips it. */
export const REBUTTAL_REDOS_LABEL = "Rebuttal redos";

/** The name the file shows for a judge whose account was deleted. */
export const DELETED_ACCOUNT_NAME = "Deleted account";

/** Statuses a debater sees on their board: the judge has sent the redo. */
export const STUDENT_VISIBLE_REDO_STATUSES: readonly RedoStatus[] = ["assigned", "submitted", "reviewed"];

/** Rows read per query. */
const PAGE_SIZE = 200;

/** The caller's side of a redo. */
export type RebuttalRedoRole = "judge" | "student";

/** One redo as it appears in a download. */
export interface RebuttalRedoExportRow {
  id: string;
  role: RebuttalRedoRole;
  status: string;
  roundTitle: string;
  format: string;
  side: string;
  speech: string;
  /** Display names, as the board shows them. */
  judge: string;
  student: string;
  aiInstructions: string;
  judgeInstructions: string;
  timeLimitSeconds: number;
  submissionText: string;
  hasAudio: boolean;
  feedback: string;
  rating: number | null;
  fiatPoints: number;
  dueAt: string;
  submittedAt: string;
  reviewedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Whether `error` says `rebuttal_redos` doesn't exist on this database yet. */
export function isMissingRebuttalRedoTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?rebuttal_redos\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const isoTime = (value: Date | null): string => (value instanceof Date ? value.toISOString() : "");
const toSeconds = (value: Date | null): number | null => (value instanceof Date ? Math.floor(value.getTime() / 1000) : null);

/** Display names for `ids`, in one query. Accounts that no longer exist are absent. */
async function loadNames(db: AccountDB, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const rows: Array<{ id: string; name: string }> = await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, unique));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** The debater's name as the board shows it: their account name, else the round email's local part. */
function studentName(row: RebuttalRedoRow, names: Map<string, string>): string {
  return (row.studentId && names.get(row.studentId)) || row.studentEmail.split("@")[0] || "Debater";
}

function toExportRow(row: RebuttalRedoRow, userId: string, names: Map<string, string>): RebuttalRedoExportRow {
  const status: RedoStatus = isRedoStatus(row.status) ? row.status : "draft";
  return {
    id: row.id,
    role: row.judgeId === userId ? "judge" : "student",
    status,
    roundTitle: row.roundTitle,
    format: row.format,
    side: row.side,
    speech: row.speech,
    judge: names.get(row.judgeId) ?? DELETED_ACCOUNT_NAME,
    student: studentName(row, names),
    aiInstructions: row.aiInstructions,
    judgeInstructions: row.judgeInstructions,
    timeLimitSeconds: row.timeLimitSeconds,
    submissionText: row.submissionText,
    hasAudio: Boolean(row.audioKey),
    feedback: row.feedback,
    rating: row.rating ?? null,
    fiatPoints: fiatPointsFor({ status, submittedAt: toSeconds(row.submittedAt), dueAt: toSeconds(row.dueAt), rating: row.rating ?? null }),
    dueAt: isoTime(row.dueAt),
    submittedAt: isoTime(row.submittedAt),
    reviewedAt: isoTime(row.reviewedAt),
    createdAt: isoTime(row.createdAt),
    updatedAt: isoTime(row.updatedAt),
  };
}

/** The rows the caller may see: everything they judge, and sent redos assigned to them (by account or unclaimed email). */
async function ownRedoFilter(db: AccountDB, userId: string): Promise<SQL | undefined> {
  const [me]: Array<{ email: string; isAnonymous: boolean | null }> = await db
    .select({ email: user.email, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  const email = me && !me.isAnonymous ? me.email.trim().toLowerCase() : "";
  const mineAsStudent = email
    ? or(eq(rebuttalRedos.studentId, userId), and(isNull(rebuttalRedos.studentId), sql`lower(${rebuttalRedos.studentEmail}) = ${email}`))
    : eq(rebuttalRedos.studentId, userId);
  return or(eq(rebuttalRedos.judgeId, userId), and(mineAsStudent, inArray(rebuttalRedos.status, [...STUDENT_VISIBLE_REDO_STATUSES])));
}

/**
 * Every redo the caller wrote as judge or was sent as debater, oldest first,
 * up to `maxRows`, and whether more were left out. Redos between other
 * people, and drafts or skipped redos the caller was only the debater of, are
 * never read. A missing table answers an empty list.
 */
export async function exportOwnRebuttalRedoRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: RebuttalRedoExportRow[]; truncated: boolean }> {
  const raw: RebuttalRedoRow[] = [];
  let truncated = false;
  try {
    const mine = await ownRedoFilter(db, userId);
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const limit = Math.min(PAGE_SIZE, maxRows - raw.length + 1);
      if (limit <= 0) break;
      const page: RebuttalRedoRow[] = await db
        .select()
        .from(rebuttalRedos)
        .where(mine)
        .orderBy(asc(rebuttalRedos.createdAt), asc(rebuttalRedos.id))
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
    if (isMissingRebuttalRedoTable(error)) return { rows: [], truncated: false };
    throw error;
  }
  const names = await loadNames(db, raw.flatMap((row) => [row.judgeId, row.studentId ?? ""]));
  return { rows: raw.map((row) => toExportRow(row, userId, names)), truncated };
}

/**
 * The list as a download for the per-table export
 * (`?export=sql&key=rebuttalRedos`), in Export all's `moreSavedWork` shape
 * with only that key. A caller with no redos still gets a file.
 */
export async function exportOwnRebuttalRedos(db: AccountDB, userId: string, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = await exportOwnRebuttalRedoRows(db, userId, maxRows);
  const file = {
    exportedAt: now.toISOString(),
    moreSavedWork: { [REBUTTAL_REDOS_KEY]: rows },
    moreSavedWorkTruncated: truncated ? [REBUTTAL_REDOS_KEY] : [],
  };
  return { filename: `moreSavedWork-rebuttalredos-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
