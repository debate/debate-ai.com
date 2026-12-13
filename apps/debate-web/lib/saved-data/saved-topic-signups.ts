/**
 * @fileoverview **Export all**'s topic-board sign-ups and research squads:
 * the caller's own sign-ups (`topic_signups`) and the squads they are in or
 * started (`topic_squads` / `topic_squad_members`), both on Practice Debates →
 * Topic Sign-ups.
 *
 * A sign-up is one account's row (role, side, note), so the caller's rows are
 * exported as stored, minus `user_id`. A squad is shared: its name and "about"
 * are written by its starter and shown on the board to everyone, and its
 * member rows belong to other accounts. The export keeps only what the caller
 * can already see on the board about squads they belong to (or started and
 * left): the squad's topic, name and about, whether they started it, whether
 * they are still in it, and when they joined. Other members are never read.
 *
 * Neither list is a `SAVED_SQL_TOOLS` record store (text ids, no `client_id` /
 * `data` JSON), and the tables are created on first use of the board
 * (`ensureTopicSignupTables`), so every read answers "nothing saved" when they
 * don't exist yet. They ride along under `moreSavedWork.topicSignups` and
 * `moreSavedWork.topicSquads` in **Export all** and the Practice Debates
 * download, and the per-table export (`?export=sql&key=<key>`) serves each on
 * its own.
 *
 * Read-only: **Restore from export…** skips both keys with a reason (sign-ups
 * and squads are live board state; restoring one could re-open a squad its
 * members closed).
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { and, asc, eq, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { topicSignups, topicSquadMembers, topicSquads, type TopicSignupRow } from "@/lib/database/schema";
import type { SavedItemExport } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The `moreSavedWork` key of the caller's topic sign-ups. */
export const TOPIC_SIGNUPS_KEY = "topicSignups";

/** The `moreSavedWork` key of the research squads the caller is in or started. */
export const TOPIC_SQUADS_KEY = "topicSquads";

/** Every topic-board key, in the order Export all writes them. */
export const TOPIC_BOARD_KEYS = [TOPIC_SIGNUPS_KEY, TOPIC_SQUADS_KEY] as const;
export type TopicBoardKey = (typeof TOPIC_BOARD_KEYS)[number];

/** How Restore names each list when it skips one. */
export const TOPIC_BOARD_LABELS: Readonly<Record<TopicBoardKey, string>> = {
  [TOPIC_SIGNUPS_KEY]: "Topic sign-ups",
  [TOPIC_SQUADS_KEY]: "Research squads",
};

export const isTopicBoardKey = (key: string): key is TopicBoardKey => (TOPIC_BOARD_KEYS as readonly string[]).includes(key);

/** Whether `error` says a topic-board table doesn't exist on this database yet (the board was never opened). */
export function isMissingTopicBoardTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?(topic_signups|topic_squads|topic_squad_members)\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingTopicBoardTable(error)) return empty;
    throw error;
  }
}

const isoTime = (value: unknown): unknown => (value instanceof Date ? value.toISOString() : value);

type ExportRows = { rows: Record<string, unknown>[]; truncated: boolean };

/** One squad row joined with the caller's own membership (`joinedAt` null when they started it and left). */
type OwnSquadRow = { squad: typeof topicSquads.$inferSelect; joinedAt: Date | null };

/** A sign-up as it appears in an export: every column but `user_id`, timestamps as ISO strings. */
export function topicSignupExportRow(row: TopicSignupRow): Record<string, unknown> {
  const { userId: _userId, createdAt, updatedAt, ...rest } = row;
  return { ...rest, createdAt: isoTime(createdAt), updatedAt: isoTime(updatedAt) };
}

/** The caller's sign-ups, oldest first, up to `maxRows`; `truncated` says whether more were left out. */
export async function exportOwnTopicSignupRows(db: AccountDB, userId: string, maxRows: number): Promise<ExportRows> {
  const rows = await orEmpty(
    async () =>
      (await db
        .select()
        .from(topicSignups)
        .where(eq(topicSignups.userId, userId))
        .orderBy(asc(topicSignups.createdAt), asc(topicSignups.id))
        .limit(maxRows + 1)) as TopicSignupRow[],
    [] as TopicSignupRow[],
  );
  return { rows: rows.slice(0, maxRows).map(topicSignupExportRow), truncated: rows.length > maxRows };
}

/**
 * The squads the caller is in or started, oldest first, up to `maxRows`. Each
 * row is the squad's board fields (topic, name, about) plus `startedByYou`,
 * `member` and `joinedAt` (null once they left). Never another member's id,
 * and never the starter's id.
 */
export async function exportOwnTopicSquadRows(db: AccountDB, userId: string, maxRows: number): Promise<ExportRows> {
  const rows: OwnSquadRow[] = await orEmpty(
    async () =>
      (await db
        .select({ squad: topicSquads, joinedAt: topicSquadMembers.joinedAt })
        .from(topicSquads)
        .leftJoin(topicSquadMembers, and(eq(topicSquadMembers.squadId, topicSquads.id), eq(topicSquadMembers.userId, userId)))
        .where(or(eq(topicSquads.creatorId, userId), eq(topicSquadMembers.userId, userId)))
        .orderBy(asc(topicSquads.createdAt), asc(topicSquads.id))
        .limit(maxRows + 1)) as OwnSquadRow[],
    [] as OwnSquadRow[],
  );
  return {
    rows: rows.slice(0, maxRows).map(({ squad, joinedAt }) => {
      const { creatorId, createdAt, ...rest } = squad;
      return {
        ...rest,
        startedByYou: creatorId === userId,
        member: joinedAt !== null,
        joinedAt: joinedAt ? isoTime(joinedAt) : null,
        createdAt: isoTime(createdAt),
      };
    }),
    truncated: rows.length > maxRows,
  };
}

/** Both lists as `moreSavedWork` lists, with the keys that were cut off. Another user's sign-ups are never read. */
export async function exportOwnTopicBoardRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: Record<TopicBoardKey, Record<string, unknown>[]>; truncated: TopicBoardKey[] }> {
  const signups = await exportOwnTopicSignupRows(db, userId, maxRows);
  const squads = await exportOwnTopicSquadRows(db, userId, maxRows);
  return {
    rows: { [TOPIC_SIGNUPS_KEY]: signups.rows, [TOPIC_SQUADS_KEY]: squads.rows },
    truncated: [...(signups.truncated ? [TOPIC_SIGNUPS_KEY] : []), ...(squads.truncated ? [TOPIC_SQUADS_KEY] : [])] as TopicBoardKey[],
  };
}

/**
 * One list as a download for the per-table export (`?export=sql&key=<key>`),
 * in Export all's `moreSavedWork` shape with only that key. A caller with
 * nothing saved still gets a file, with an empty list.
 */
export async function exportOwnTopicBoardList(db: AccountDB, userId: string, key: TopicBoardKey, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = key === TOPIC_SIGNUPS_KEY ? await exportOwnTopicSignupRows(db, userId, maxRows) : await exportOwnTopicSquadRows(db, userId, maxRows);
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [key]: rows }, moreSavedWorkTruncated: truncated ? [key] : [] };
  return { filename: `moreSavedWork-${key.toLowerCase()}-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
