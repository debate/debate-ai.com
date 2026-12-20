/**
 * @fileoverview Load, authorize and serialize group watch sessions.
 *
 * @module lib/group-watch/server
 */
import { and, desc, eq, inArray, or } from "drizzle-orm";
import {
  canAccessGroupWatchSession,
  isGroupWatchStatus,
  isGroupWatchVideoKind,
  type GroupWatchMember,
  type GroupWatchMessage,
  type GroupWatchSessionView,
} from "@debate-ai/team-collaboration";
import { getDBFromContext } from "@/lib/database/context";
import {
  groupWatchMessages,
  groupWatchSessionMembers,
  groupWatchSessions,
  member,
} from "@/lib/database/schema";
import { loadActiveOrganization } from "@/lib/organizations/server";
import { ensureGroupWatchTables } from "./ensure-tables";

export type GroupWatchDb = Awaited<ReturnType<typeof getDBFromContext>>;

export async function groupWatchDb(): Promise<GroupWatchDb> {
  const db = await getDBFromContext();
  await ensureGroupWatchTables(db);
  return db;
}

export function toSessionView(
  row: typeof groupWatchSessions.$inferSelect,
  viewerId: string,
  includeJoinCode: boolean,
): GroupWatchSessionView {
  return {
    id: row.id,
    hostUserId: row.hostUserId,
    hostName: row.hostName,
    organizationId: row.organizationId,
    title: row.title,
    videoId: row.videoId,
    videoTitle: row.videoTitle,
    videoKind: isGroupWatchVideoKind(row.videoKind) ? row.videoKind : "lecture",
    status: isGroupWatchStatus(row.status) ? row.status : "scheduled",
    scheduledDate: row.scheduledDate,
    scheduledTime: row.scheduledTime,
    playing: Boolean(row.playing),
    positionSeconds: row.positionSeconds,
    playbackUpdatedAt: row.playbackUpdatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    isHost: row.hostUserId === viewerId,
    ...(includeJoinCode ? { joinCode: row.joinCode } : {}),
  };
}

export async function loadSession(db: GroupWatchDb, sessionId: string) {
  const [row] = await db.select().from(groupWatchSessions).where(eq(groupWatchSessions.id, sessionId)).limit(1);
  return row ?? null;
}

export async function viewerOrgMemberIds(
  db: GroupWatchDb,
  userId: string,
  organizationId: string | null,
): Promise<Set<string> | null> {
  if (!organizationId) return null;
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, organizationId));
  const ids = new Set<string>(rows.map((row: { userId: string }) => row.userId));
  return ids.has(userId) ? ids : new Set<string>();
}

export async function hasJoined(db: GroupWatchDb, sessionId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ userId: groupWatchSessionMembers.userId })
    .from(groupWatchSessionMembers)
    .where(and(eq(groupWatchSessionMembers.sessionId, sessionId), eq(groupWatchSessionMembers.userId, userId)))
    .limit(1);
  return Boolean(row);
}

export async function authorizeSession(input: {
  db: GroupWatchDb;
  session: typeof groupWatchSessions.$inferSelect;
  userId: string;
  joinCode?: string | null;
}): Promise<boolean> {
  const alreadyJoined = await hasJoined(input.db, input.session.id, input.userId);
  const organizationMemberIds = await viewerOrgMemberIds(input.db, input.userId, input.session.organizationId);
  return canAccessGroupWatchSession({
    session: input.session,
    userId: input.userId,
    organizationMemberIds,
    alreadyJoined,
    joinCode: input.joinCode,
    sessionJoinCode: input.session.joinCode,
  });
}

export async function listVisibleSessions(
  db: GroupWatchDb,
  userId: string,
  activeOrganizationId: string | null | undefined,
): Promise<(typeof groupWatchSessions.$inferSelect)[]> {
  const org = await loadActiveOrganization(db as never, userId, activeOrganizationId);
  const joined = await db
    .select({ sessionId: groupWatchSessionMembers.sessionId })
    .from(groupWatchSessionMembers)
    .where(eq(groupWatchSessionMembers.userId, userId));
  const joinedIds = joined.map((row: { sessionId: string }) => row.sessionId);

  const clauses = [eq(groupWatchSessions.hostUserId, userId)];
  if (org) clauses.push(eq(groupWatchSessions.organizationId, org.id));
  if (joinedIds.length) clauses.push(inArray(groupWatchSessions.id, joinedIds));

  return db
    .select()
    .from(groupWatchSessions)
    .where(or(...clauses))
    .orderBy(desc(groupWatchSessions.updatedAt));
}

export async function listMembers(db: GroupWatchDb, sessionId: string): Promise<GroupWatchMember[]> {
  const rows = await db
    .select()
    .from(groupWatchSessionMembers)
    .where(eq(groupWatchSessionMembers.sessionId, sessionId));
  return rows.map((row: typeof groupWatchSessionMembers.$inferSelect) => ({
    userId: row.userId,
    displayName: row.displayName,
    joinedAt: row.joinedAt,
  }));
}

export async function listMessages(db: GroupWatchDb, sessionId: string): Promise<GroupWatchMessage[]> {
  const rows = await db
    .select()
    .from(groupWatchMessages)
    .where(eq(groupWatchMessages.sessionId, sessionId))
    .orderBy(groupWatchMessages.createdAt);
  return rows.map((row: typeof groupWatchMessages.$inferSelect) => ({
    id: row.id,
    sessionId: row.sessionId,
    userId: row.userId,
    displayName: row.displayName,
    body: row.body,
    createdAt: row.createdAt,
  }));
}

export async function upsertMember(
  db: GroupWatchDb,
  sessionId: string,
  userId: string,
  displayName: string,
): Promise<void> {
  if (await hasJoined(db, sessionId, userId)) {
    await db
      .update(groupWatchSessionMembers)
      .set({ displayName })
      .where(and(eq(groupWatchSessionMembers.sessionId, sessionId), eq(groupWatchSessionMembers.userId, userId)));
    return;
  }
  await db.insert(groupWatchSessionMembers).values({ sessionId, userId, displayName, joinedAt: Date.now() });
}
