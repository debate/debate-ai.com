/**
 * @fileoverview Read and write messages left on a school page for its coaches.
 *
 * @module lib/school-claims/messages
 */

import { and, desc, eq, isNull } from "drizzle-orm"
import type { getDBFromContext } from "@/lib/database/context"
import { schoolMessages, user } from "@/lib/database/schema"
import { ensureSchoolMessageTables } from "./ensure-message-tables"

type Db = Awaited<ReturnType<typeof getDBFromContext>>

/** One school-page message as owners see it. */
export interface SchoolMessageView {
  id: number
  body: string
  senderName: string
  senderId: string
  /** Epoch milliseconds. */
  createdAt: number
  readAt: number | null
}

export const MAX_SCHOOL_MESSAGE_LENGTH = 2000
export const SCHOOL_MESSAGE_PAGE_SIZE = 50

/** Trims and refuses empty / overlong bodies. */
export function normalizeSchoolMessageBody(raw: unknown): { ok: true; body: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Provide a message body." }
  const body = raw.trim()
  if (!body) return { ok: false, error: "Write a message before sending." }
  if (body.length > MAX_SCHOOL_MESSAGE_LENGTH) {
    return { ok: false, error: `Keep messages under ${MAX_SCHOOL_MESSAGE_LENGTH} characters.` }
  }
  return { ok: true, body }
}

/** Inserts a message from `senderId` onto `schoolSlug`. */
export async function insertSchoolMessage(
  db: Db,
  { schoolSlug, senderId, body }: { schoolSlug: string; senderId: string; body: string },
): Promise<SchoolMessageView> {
  await ensureSchoolMessageTables(db)
  const inserted = await db
    .insert(schoolMessages)
    .values({ schoolSlug, senderId, body })
    .returning({ id: schoolMessages.id, createdAt: schoolMessages.createdAt })
  const row = inserted[0]
  const [sender] = await db.select({ name: user.name }).from(user).where(eq(user.id, senderId)).limit(1)
  return {
    id: row.id,
    body,
    senderId,
    senderName: sender?.name?.trim() || "Someone",
    createdAt: row.createdAt.getTime(),
    readAt: null,
  }
}

/** Newest-first messages for a school (owners / staff). */
export async function listSchoolMessages(db: Db, schoolSlug: string, limit = SCHOOL_MESSAGE_PAGE_SIZE): Promise<SchoolMessageView[]> {
  await ensureSchoolMessageTables(db)
  const rows = await db
    .select({
      id: schoolMessages.id,
      body: schoolMessages.body,
      senderId: schoolMessages.senderId,
      senderName: user.name,
      createdAt: schoolMessages.createdAt,
      readAt: schoolMessages.readAt,
    })
    .from(schoolMessages)
    .leftJoin(user, eq(user.id, schoolMessages.senderId))
    .where(eq(schoolMessages.schoolSlug, schoolSlug))
    .orderBy(desc(schoolMessages.createdAt), desc(schoolMessages.id))
    .limit(limit)
  const listed: SchoolMessageView[] = []
  for (const row of rows) {
    listed.push({
      id: row.id,
      body: row.body,
      senderId: row.senderId,
      senderName: row.senderName?.trim() || "Someone",
      createdAt: row.createdAt.getTime(),
      readAt: row.readAt ? row.readAt.getTime() : null,
    })
  }
  return listed
}

/** Marks every unread message on the school as read. */
export async function markSchoolMessagesRead(db: Db, schoolSlug: string): Promise<number> {
  await ensureSchoolMessageTables(db)
  const result = await db
    .update(schoolMessages)
    .set({ readAt: new Date() })
    .where(and(eq(schoolMessages.schoolSlug, schoolSlug), isNull(schoolMessages.readAt)))
  return Number(result.rowsAffected ?? 0)
}

/** Unread count for a school (badge / inbox summary). */
export async function countUnreadSchoolMessages(db: Db, schoolSlug: string): Promise<number> {
  await ensureSchoolMessageTables(db)
  const rows = await db
    .select({ id: schoolMessages.id })
    .from(schoolMessages)
    .where(and(eq(schoolMessages.schoolSlug, schoolSlug), isNull(schoolMessages.readAt)))
  return rows.length
}
