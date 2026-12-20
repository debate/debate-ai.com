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
 * The saved-data summary counts them (`sqlTools`, {@link GROUP_LESSONS_TOOL},
 * `countOwnGroupLessons`) and `GET /api/settings/saved-data/more/groupLessons`
 * lists them (`listOwnGroupLessonsPage`) — each row linking to its session
 * page, with the join code only on sessions the caller hosts — or downloads
 * one (`exportOwnGroupLesson`). No page reads those since #2542 removed
 * Settings' Manage list; see `dev-docs/database/app-schema.md`.
 *
 * Read-only: **Restore from export…** skips the list with a reason (sessions
 * are planned, joined and ended in Group Lessons), and Manage has no delete.
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { and, asc, count, desc, eq, inArray, or } from "drizzle-orm";
import { buildGroupWatchOpenHref, GROUP_LESSONS_PAGE_HREF, isGroupWatchStatus, isGroupWatchVideoKind } from "@debate-ai/team-collaboration";
import type { getDBFromContext } from "@/lib/database/context";
import { groupWatchMessages, groupWatchSessionMembers, groupWatchSessions, type GroupWatchSessionRow } from "@/lib/database/schema";
import type { SavedItem, SavedItemExport, SavedItemsPage } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The `moreSavedWork` key of the caller's Group Lessons sessions. */
export const GROUP_LESSONS_KEY = "groupLessons";

/** How Restore names the list when it skips it. */
export const GROUP_LESSONS_LABEL = "Group lessons";

/** Why Restore leaves the list in the file. */
export const GROUP_LESSONS_RESTORE_REASON = "Restore doesn't bring these back; sessions are planned, joined and ended in Group Lessons.";

/** How Settings lists Group Lessons: label and the Teamwork tab that holds them. */
export const GROUP_LESSONS_TOOL = {
  key: GROUP_LESSONS_KEY,
  label: GROUP_LESSONS_LABEL,
  href: GROUP_LESSONS_PAGE_HREF,
} as const;

/** A Manage-list page of sessions: the other lists' shape, with the session's own text id. */
export type GroupLessonsPage = Omit<SavedItemsPage, "items"> & { items: Array<Omit<SavedItem, "id"> & { id: string }> };

/** Longest list title for a session; longer text is clipped with "…" (matches `SQL_TOOL_TITLE_MAX`). */
export const GROUP_LESSON_TITLE_MAX = 80;

/** Most sessions one Manage search reads; titles are built from several columns, so the filter runs in memory. */
export const GROUP_LESSON_SEARCH_SCAN_MAX = 2000;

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

/** Runs a read, answering `empty` when a `group_watch_*` table doesn't exist yet; any other error is rethrown. */
async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingGroupWatchTable(error)) return empty;
    throw error;
  }
}

/**
 * Sessions `userId` hosts or joined. `id IN (SELECT session_id … WHERE
 * user_id = ?)` binds one parameter however many sessions they joined.
 */
function ownSession(db: AccountDB, userId: string) {
  return or(
    eq(groupWatchSessions.hostUserId, userId),
    inArray(
      groupWatchSessions.id,
      db.select({ id: groupWatchSessionMembers.sessionId }).from(groupWatchSessionMembers).where(eq(groupWatchSessionMembers.userId, userId)),
    ),
  );
}

const oneLine = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

const clip = (value: string): string =>
  value.length > GROUP_LESSON_TITLE_MAX ? `${value.slice(0, GROUP_LESSON_TITLE_MAX - 1).trimEnd()}…` : value;

const STATUS_LABELS = { scheduled: "Planned", live: "Live", ended: "Ended" } as const;

/**
 * Title for one session as `userId` sees it in Manage: its title (or the
 * video's when blank), the video when it differs, whether they host it, and
 * where it stands with the planned day — "Film study · TOC Finals · Hosting ·
 * Planned 2026-12-21 18:30". Clipped to {@link GROUP_LESSON_TITLE_MAX}.
 */
export function groupLessonTitle(
  row: Pick<GroupWatchSessionRow, "title" | "videoTitle" | "hostUserId" | "status" | "scheduledDate" | "scheduledTime">,
  userId: string,
): string {
  const title = oneLine(row.title);
  const video = oneLine(row.videoTitle);
  const head = [title || video || "Group lesson", title && video && video !== title ? video : ""].filter(Boolean).join(" · ");
  const status = STATUS_LABELS[isGroupWatchStatus(row.status) ? row.status : "scheduled"];
  const when = status === "Planned" ? oneLine([row.scheduledDate, row.scheduledTime].filter(Boolean).join(" ")) : "";
  return clip(`${head} · ${row.hostUserId === userId ? "Hosting" : "Joined"} · ${when ? `${status} ${when}` : status}`);
}

/** The session page for `userId`; the join code rides along only on sessions they host. */
export function groupLessonHref(row: Pick<GroupWatchSessionRow, "id" | "hostUserId" | "joinCode">, userId: string): string {
  return buildGroupWatchOpenHref(row.id, row.hostUserId === userId ? row.joinCode : undefined);
}

/** How many Group Lessons sessions `userId` hosts or joined; 0 when the tables don't exist yet. */
export async function countOwnGroupLessons(db: AccountDB, userId: string): Promise<number> {
  return orEmpty(async () => {
    const [row] = await db.select({ value: count() }).from(groupWatchSessions).where(ownSession(db, userId));
    return Number(row?.value ?? 0);
  }, 0);
}

/**
 * One most-recently-updated-first page of the caller's sessions for the
 * Manage list, in the shape of the other More saved work lists (`{ items,
 * hasMore, deletable: false }`). Each item's `id` is the session's own (text)
 * id and its link opens the session page ({@link groupLessonHref}). A
 * non-blank `query` keeps sessions whose title contains it, scanning the
 * newest {@link GROUP_LESSON_SEARCH_SCAN_MAX}. Sessions the caller has no seat
 * in are never read.
 */
export async function listOwnGroupLessonsPage(db: AccountDB, userId: string, limit: number, offset = 0, query = ""): Promise<GroupLessonsPage> {
  const q = query.trim().toLowerCase();
  const rows = await orEmpty(async () => {
    const base = db
      .select()
      .from(groupWatchSessions)
      .where(ownSession(db, userId))
      .orderBy(desc(groupWatchSessions.updatedAt), desc(groupWatchSessions.id));
    return (q ? await base.limit(GROUP_LESSON_SEARCH_SCAN_MAX) : await base.limit(limit + 1).offset(offset)) as GroupWatchSessionRow[];
  }, [] as GroupWatchSessionRow[]);
  const items = rows
    .map((row) => ({
      id: row.id,
      title: groupLessonTitle(row, userId),
      updatedAt: isoFromMs(row.updatedAt) || new Date(0).toISOString(),
      href: groupLessonHref(row, userId),
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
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
 * `raw` sessions with only `userId`'s part of each: when they joined, how
 * many joined (never who), and the messages they wrote. Member counts and
 * messages are read in id chunks under D1's bound-parameter limit.
 */
async function withCallerPart(db: AccountDB, userId: string, raw: readonly GroupWatchSessionRow[]): Promise<GroupLessonExportRow[]> {
  const joinedAt = new Map<string, number>();
  const memberCounts = new Map<string, number>();
  const messages = new Map<string, GroupLessonMessageExport[]>();
  for (const ids of chunks(raw.map((row) => row.id))) {
    const memberships: Array<{ sessionId: string; joinedAt: number }> = await db
      .select({ sessionId: groupWatchSessionMembers.sessionId, joinedAt: groupWatchSessionMembers.joinedAt })
      .from(groupWatchSessionMembers)
      .where(and(eq(groupWatchSessionMembers.userId, userId), inArray(groupWatchSessionMembers.sessionId, ids)));
    for (const m of memberships) joinedAt.set(m.sessionId, m.joinedAt);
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
  return raw.map((row) =>
    groupLessonExportRow(row, userId, { joinedAt: joinedAt.get(row.id) ?? null, memberCount: memberCounts.get(row.id) ?? 0, messages: messages.get(row.id) }),
  );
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
  return orEmpty(async () => {
    const mine = ownSession(db, userId);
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
    return { rows: await withCallerPart(db, userId, raw), truncated };
  }, { rows: [] as GroupLessonExportRow[], truncated: false });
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

/**
 * One of the caller's sessions as a download for its **Export** link in
 * Manage, in the same `moreSavedWork` shape; `null` when it doesn't exist,
 * the caller has no seat in it, or the tables don't exist yet.
 */
export async function exportOwnGroupLesson(db: AccountDB, userId: string, id: string, now = new Date()): Promise<SavedItemExport | null> {
  const rows = await orEmpty(async () => {
    const [row] = (await db
      .select()
      .from(groupWatchSessions)
      .where(and(eq(groupWatchSessions.id, id), ownSession(db, userId)))
      .limit(1)) as GroupWatchSessionRow[];
    return row ? withCallerPart(db, userId, [row]) : [];
  }, [] as GroupLessonExportRow[]);
  if (!rows.length) return null;
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [GROUP_LESSONS_KEY]: rows }, moreSavedWorkTruncated: [] };
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  return { filename: `moreSavedWork-grouplessons-${slug}.json`, body: JSON.stringify(file, null, 2) };
}
