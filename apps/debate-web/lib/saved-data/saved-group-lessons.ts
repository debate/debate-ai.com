/**
 * @fileoverview **Export all**'s Group Lessons: every `group_watch_sessions`
 * row the caller hosts or joined (Research Workspace → Practice → Group
 * Lessons, `/practice/watch/<id>`), with only the caller's own part of it.
 *
 * A session belongs to a host and to everyone who joined it, and its
 * discussion is written by all of them, so the file keeps to what is the
 * caller's or what the session page already shows them:
 *
 * - The session's own facts: title, the round or lecture, status, the planned
 *   day and time, where the host's clock last stood, and when it was made.
 * - `hostedByYou`, and the host's display name (the page shows it).
 * - The **join code** only on sessions the caller hosts; a joiner's file never
 *   carries it.
 * - `joinedAt` when the caller joined (blank for a host who never joined their
 *   own session), and `memberCount` — how many joined, never who.
 * - `yourMessages`: only the discussion messages the caller wrote. Other
 *   people's messages, ids and names are never read.
 * - The organization id and account ids are left out.
 *
 * Sessions are read a page at a time, oldest first, up to the per-kind cap,
 * with a `truncated` flag when more were left out. The tables are created on
 * first use of Group Lessons (`ensureGroupWatchTables`) or by migration 0020,
 * so a database without them reads as nothing saved.
 *
 * Read-only: **Restore from export…** skips the list with a reason (sessions
 * are planned, joined and ended in Group Lessons).
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { and, asc, count, eq, inArray, or } from "drizzle-orm";
import { isGroupWatchStatus, isGroupWatchVideoKind } from "@debate-ai/team-collaboration";
import type { getDBFromContext } from "@/lib/database/context";
import { groupWatchMessages, groupWatchSessionMembers, groupWatchSessions, type GroupWatchSessionRow } from "@/lib/database/schema";
import type { SavedItemExport } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The `moreSavedWork` key of the caller's Group Lessons sessions. */
export const GROUP_LESSONS_KEY = "groupLessons";

/** How Restore names the list when it skips it. */
export const GROUP_LESSONS_LABEL = "Group lessons";

/** Why Restore leaves the list in the file. */
export const GROUP_LESSONS_RESTORE_REASON = "Restore doesn't bring these back; sessions are planned, joined and ended in Group Lessons.";

/** Sessions read per query. */
const PAGE_SIZE = 200;

/** Most ids in one `IN (…)` list, under D1's 100 bound parameters a statement (one more is the caller's id). */
const ID_CHUNK = 90;

/** One of the caller's own discussion messages. */
export interface GroupLessonMessageExport {
  body: string;
  createdAt: string;
}

/** One session as it appears in a download. */
export interface GroupLessonExportRow {
  id: string;
  title: string;
  videoId: string;
  videoTitle: string;
  videoKind: "round" | "lecture";
  status: "scheduled" | "live" | "ended";
  scheduledDate: string;
  scheduledTime: string;
  hostedByYou: boolean;
  hostName: string;
  /** Only on sessions the caller hosts. */
  joinCode?: string;
  joinedAt: string;
  memberCount: number;
  positionSeconds: number;
  createdAt: string;
  updatedAt: string;
  yourMessages: GroupLessonMessageExport[];
}

/** Whether `error` says a `group_watch_*` table doesn't exist on this database yet. */
export function isMissingGroupWatchTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?group_watch_(sessions|session_members|messages)\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** An epoch-millisecond column as ISO text; blank for 0, a missing value or one that isn't a real time. */
function isoFromMs(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function chunks<T>(items: readonly T[], size = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The session row as `userId` may keep it, given their membership, the member count and their own messages. */
export function groupLessonExportRow(
  row: GroupWatchSessionRow,
  userId: string,
  extra: { joinedAt?: number | null; memberCount?: number; messages?: readonly GroupLessonMessageExport[] } = {},
): GroupLessonExportRow {
  const hostedByYou = row.hostUserId === userId;
  return {
    id: row.id,
    title: row.title,
    videoId: row.videoId,
    videoTitle: row.videoTitle,
    videoKind: isGroupWatchVideoKind(row.videoKind) ? row.videoKind : "lecture",
    status: isGroupWatchStatus(row.status) ? row.status : "scheduled",
    scheduledDate: row.scheduledDate ?? "",
    scheduledTime: row.scheduledTime ?? "",
    hostedByYou,
    hostName: row.hostName,
    ...(hostedByYou ? { joinCode: row.joinCode } : {}),
    joinedAt: isoFromMs(extra.joinedAt),
    memberCount: extra.memberCount ?? 0,
    positionSeconds: Number.isFinite(row.positionSeconds) ? row.positionSeconds : 0,
    createdAt: isoFromMs(row.createdAt),
    updatedAt: isoFromMs(row.updatedAt),
    yourMessages: [...(extra.messages ?? [])],
  };
}

/**
 * Every session the caller hosts or joined, oldest first, up to `maxRows`,
 * and whether more were left out, each with only the caller's part (see the
 * file comment). Sessions the caller has no seat in are never read. A missing
 * table answers an empty list.
 */
export async function exportOwnGroupLessonRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: GroupLessonExportRow[]; truncated: boolean }> {
  try {
    const memberships: Array<{ sessionId: string; joinedAt: number }> = await db
      .select({ sessionId: groupWatchSessionMembers.sessionId, joinedAt: groupWatchSessionMembers.joinedAt })
      .from(groupWatchSessionMembers)
      .where(eq(groupWatchSessionMembers.userId, userId));
    const joinedAt = new Map(memberships.map((m) => [m.sessionId, m.joinedAt]));
    // Hosted, or joined: `id IN (SELECT session_id … WHERE user_id = ?)` binds one parameter however many there are.
    const mine = or(
      eq(groupWatchSessions.hostUserId, userId),
      inArray(
        groupWatchSessions.id,
        db.select({ id: groupWatchSessionMembers.sessionId }).from(groupWatchSessionMembers).where(eq(groupWatchSessionMembers.userId, userId)),
      ),
    );

    const raw: GroupWatchSessionRow[] = [];
    let truncated = false;
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const limit = Math.min(PAGE_SIZE, maxRows - raw.length + 1);
      if (limit <= 0) break;
      const page: GroupWatchSessionRow[] = await db
        .select()
        .from(groupWatchSessions)
        .where(mine)
        .orderBy(asc(groupWatchSessions.createdAt), asc(groupWatchSessions.id))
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

    const memberCounts = new Map<string, number>();
    const messages = new Map<string, GroupLessonMessageExport[]>();
    for (const ids of chunks(raw.map((row) => row.id))) {
      const counted: Array<{ sessionId: string; value: number }> = await db
        .select({ sessionId: groupWatchSessionMembers.sessionId, value: count() })
        .from(groupWatchSessionMembers)
        .where(inArray(groupWatchSessionMembers.sessionId, ids))
        .groupBy(groupWatchSessionMembers.sessionId);
      for (const row of counted) memberCounts.set(row.sessionId, Number(row.value));
      const own: Array<{ sessionId: string; body: string; createdAt: number }> = await db
        .select({ sessionId: groupWatchMessages.sessionId, body: groupWatchMessages.body, createdAt: groupWatchMessages.createdAt })
        .from(groupWatchMessages)
        .where(and(eq(groupWatchMessages.userId, userId), inArray(groupWatchMessages.sessionId, ids)))
        .orderBy(asc(groupWatchMessages.createdAt), asc(groupWatchMessages.id));
      for (const message of own) {
        const list = messages.get(message.sessionId) ?? [];
        list.push({ body: message.body, createdAt: isoFromMs(message.createdAt) });
        messages.set(message.sessionId, list);
      }
    }

    return {
      rows: raw.map((row) =>
        groupLessonExportRow(row, userId, { joinedAt: joinedAt.get(row.id) ?? null, memberCount: memberCounts.get(row.id) ?? 0, messages: messages.get(row.id) }),
      ),
      truncated,
    };
  } catch (error) {
    if (isMissingGroupWatchTable(error)) return { rows: [], truncated: false };
    throw error;
  }
}

/**
 * The list as a download for the per-table export
 * (`?export=sql&key=groupLessons`), in Export all's `moreSavedWork` shape
 * with only that key. A caller with no sessions still gets a file.
 */
export async function exportOwnGroupLessons(db: AccountDB, userId: string, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = await exportOwnGroupLessonRows(db, userId, maxRows);
  const file = {
    exportedAt: now.toISOString(),
    moreSavedWork: { [GROUP_LESSONS_KEY]: rows },
    moreSavedWorkTruncated: truncated ? [GROUP_LESSONS_KEY] : [],
  };
  return { filename: `moreSavedWork-grouplessons-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
