/**
 * @fileoverview Database half of shareable video playlists: load, upsert,
 * delete, and access checks. Content still syncs via tool-records; this table
 * is the public snapshot strangers can read.
 *
 * @module lib/video-playlists/queries
 */

import { and, eq } from "drizzle-orm";
import type { DB } from "@/lib/contacts/server";
import { user, videoPlaylists } from "@/lib/database/schema";
import { ensureVideoPlaylistTables } from "./ensure-tables";

/** Cap mirrored from `@debate-ai/videos` — keep in sync with MAX_VIDEOS_PER_PLAYLIST. */
export const MAX_PLAYLIST_VIDEOS = 2000;
/** Cap mirrored from `@debate-ai/videos` — keep in sync with MAX_PLAYLIST_NAME_LENGTH. */
export const MAX_PLAYLIST_NAME_LENGTH = 60;

export interface SharedVideoPlaylist {
  id: string;
  name: string;
  videoIds: string[];
  isPublic: boolean;
  ownerId: string;
  ownerName: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PlaylistAccess {
  playlist: SharedVideoPlaylist;
  isOwner: boolean;
  canView: boolean;
  canEdit: boolean;
}

function epochSeconds(date: Date | null | undefined): number {
  return date ? Math.floor(date.getTime() / 1000) : 0;
}

/** Parses the JSON video-id list, dropping bad entries and capping length. */
export function parseVideoIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(parsed.filter((id): id is string => typeof id === "string" && id.trim() !== "")),
    ].slice(0, MAX_PLAYLIST_VIDEOS);
  } catch {
    return [];
  }
}

/** Validates a name the same way the client does (length + non-empty). */
export function normalizeSharedPlaylistName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Enter a name for the playlist." };
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return { ok: false, error: "Enter a name for the playlist." };
  if (name.length > MAX_PLAYLIST_NAME_LENGTH) {
    return { ok: false, error: `Use ${MAX_PLAYLIST_NAME_LENGTH} characters or fewer.` };
  }
  return { ok: true, name };
}

/** Validates a video-id list from a JSON body. */
export function normalizeVideoIds(raw: unknown): { ok: true; videoIds: string[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "videoIds must be a list of video ids." };
  if (raw.length > MAX_PLAYLIST_VIDEOS) {
    return { ok: false, error: `A playlist holds up to ${MAX_PLAYLIST_VIDEOS} videos.` };
  }
  if (raw.some((id) => typeof id !== "string")) {
    return { ok: false, error: "videoIds must be a list of video ids." };
  }
  return {
    ok: true,
    videoIds: [...new Set((raw as string[]).map((id) => id.trim()).filter(Boolean))].slice(0, MAX_PLAYLIST_VIDEOS),
  };
}

function rowToPlaylist(
  row: typeof videoPlaylists.$inferSelect,
  ownerName: string | null,
): SharedVideoPlaylist {
  return {
    id: row.id,
    name: row.name,
    videoIds: parseVideoIds(row.videoIds),
    isPublic: row.isPublic,
    ownerId: row.userId,
    ownerName,
    createdAt: epochSeconds(row.createdAt),
    updatedAt: epochSeconds(row.updatedAt),
  };
}

/** Loads one playlist row with the owner's display name, or `null`. */
export async function getSharedPlaylist(db: DB, id: string): Promise<SharedVideoPlaylist | null> {
  await ensureVideoPlaylistTables(db);
  const rows = await db
    .select({
      playlist: videoPlaylists,
      ownerName: user.name,
    })
    .from(videoPlaylists)
    .leftJoin(user, eq(user.id, videoPlaylists.userId))
    .where(eq(videoPlaylists.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return rowToPlaylist(row.playlist, row.ownerName ?? null);
}

/**
 * Resolves a playlist for a viewer. Private playlists answer like missing ones
 * to anyone who is not the owner (404 semantics at the route layer).
 */
export async function resolvePlaylistAccess(
  db: DB,
  id: string,
  userId: string | null | undefined,
): Promise<PlaylistAccess | null> {
  const playlist = await getSharedPlaylist(db, id);
  if (!playlist) return null;
  const isOwner = !!userId && userId === playlist.ownerId;
  const canView = playlist.isPublic || isOwner;
  if (!canView) return null;
  return { playlist, isOwner, canView, canEdit: isOwner };
}

export interface UpsertSharedPlaylistInput {
  id: string;
  userId: string;
  name: string;
  videoIds: string[];
  isPublic: boolean;
}

/** Creates or replaces the owner's share snapshot. */
export async function upsertSharedPlaylist(db: DB, input: UpsertSharedPlaylistInput): Promise<SharedVideoPlaylist> {
  await ensureVideoPlaylistTables(db);
  const now = new Date();
  const existing = await db
    .select()
    .from(videoPlaylists)
    .where(and(eq(videoPlaylists.id, input.id), eq(videoPlaylists.userId, input.userId)))
    .limit(1);
  const createdAt = existing[0]?.createdAt ?? now;

  if (existing[0]) {
    await db
      .update(videoPlaylists)
      .set({
        name: input.name,
        videoIds: JSON.stringify(input.videoIds),
        isPublic: input.isPublic,
        updatedAt: now,
      })
      .where(and(eq(videoPlaylists.id, input.id), eq(videoPlaylists.userId, input.userId)));
  } else {
    // Guard against id collision with another user's playlist.
    const clash = await db.select({ id: videoPlaylists.id }).from(videoPlaylists).where(eq(videoPlaylists.id, input.id)).limit(1);
    if (clash[0]) {
      throw new PlaylistIdTakenError();
    }
    await db.insert(videoPlaylists).values({
      id: input.id,
      userId: input.userId,
      name: input.name,
      videoIds: JSON.stringify(input.videoIds),
      isPublic: input.isPublic,
      createdAt,
      updatedAt: now,
    });
  }

  const saved = await getSharedPlaylist(db, input.id);
  if (!saved) throw new Error("Failed to load playlist after save.");
  return saved;
}

/** Removes the share snapshot (owner delete). Missing rows are fine. */
export async function deleteSharedPlaylist(db: DB, id: string, userId: string): Promise<void> {
  await ensureVideoPlaylistTables(db);
  await db.delete(videoPlaylists).where(and(eq(videoPlaylists.id, id), eq(videoPlaylists.userId, userId)));
}

/** Thrown when a playlist id already belongs to another account. */
export class PlaylistIdTakenError extends Error {
  constructor() {
    super("That playlist id is already in use.");
    this.name = "PlaylistIdTakenError";
  }
}
