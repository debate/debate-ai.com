/**
 * @fileoverview The video library's playlists: Favorites, the user's own
 * named playlists, and the read-only pre-made playlists.
 *
 * **Storage.** Nothing here invents a new persistence layer:
 *
 * - **Favorites** is the default playlist and stays in the existing
 *   `debateVideosFavorites` store (`state/videoLibrary.ts`). Every favourite
 *   anyone ever saved — including the legacy bare-string format that store
 *   already upgrades on read — *is* the Favorites playlist, so the feature
 *   needs no data migration and nothing can be lost by it.
 * - **User playlists** are one record each in a new `debateVideoPlaylists`
 *   collection — `{ id, name, videoIds, createdAt, updatedAt, isPublic? }` —
 *   in the same `localStorage` + `saved_tool_records` account sync every other
 *   video store uses (a catalog entry in `debate-search-evidence`,
 *   `mirrorToolRecord*` on each mutation). Signed out they stay in this
 *   browser. Making a playlist public also upserts a server snapshot
 *   (`/api/video-playlists/[id]`) after an LLM name check; private is default.
 * - **Pre-made playlists** hold nothing: see `data/premade-playlists.ts`.
 * - **The selected playlist** is a per-device preference in
 *   `debateVideoSelectedPlaylist`, deliberately not synced.
 *
 * Mutators return a result object rather than throwing, so a dialog can show
 * "you have reached the limit" or "that name is taken" as plain text.
 *
 * @module state/videoPlaylists
 */

import {
  mirrorToolRecordDelete,
  mirrorToolRecordSave,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import { requireSignIn } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import {
  findPremadePlaylist,
  premadePlaylistNames,
  type PremadePlaylist,
} from "../data/premade-playlists";
import type { DebateStyle } from "../types/videos";
import { notifyLocalRecordChange, readLocalRecords, writeLocalRecords } from "./localRecordStore";
import type { FollowedChannel } from "./videoFollowedChannels";
import { listVideoFavorites, toggleVideoFavorite } from "./videoLibrary";

/** The `localStorage` key and sync collection for the user's own playlists. */
export const VIDEO_PLAYLISTS_KEY = "debateVideoPlaylists";
/** The `localStorage` key for the playlist the page last showed (device-local). */
export const VIDEO_SELECTED_PLAYLIST_KEY = "debateVideoSelectedPlaylist";

/** The default playlist's id: always present, never renamed or deleted. */
export const FAVORITES_PLAYLIST_ID = "favorites";
/** The default playlist's display name. */
export const FAVORITES_PLAYLIST_NAME = "Favorites";

/**
 * How many playlists a user may create. Favorites and the pre-made playlists
 * are not counted. The sync route enforces the same number
 * (`maxRecords` on the `debateVideoPlaylists` catalog entry).
 */
export const MAX_USER_PLAYLISTS = 50;
/** Longest playlist name, in characters. */
export const MAX_PLAYLIST_NAME_LENGTH = 60;
/** Most videos one playlist holds; keeps a record far under the sync size cap. */
export const MAX_VIDEOS_PER_PLAYLIST = 2000;

/** A playlist the user created. */
export interface VideoPlaylist {
  /** This record's id within the collection. */
  id: string;
  /** Display name, trimmed, unique per user (case-insensitively). */
  name: string;
  /** Member video ids, in the order they were added. */
  videoIds: string[];
  /** When it was created, ISO-8601. */
  createdAt: string;
  /** When its name or members last changed, ISO-8601. */
  updatedAt: string;
  /**
   * Whether strangers can open `/videos/playlists/<id>`. Default false.
   * Only becomes true after the server LLM-approves the name.
   */
  isPublic?: boolean;
}

/** Public share URL for a user playlist (relative path). */
export function videoPlaylistSharePath(id: string): string {
  return `/videos/playlists/${encodeURIComponent(id)}`;
}

/** The My Playlists query parameter that picks the playlist to show. */
export const PLAYLIST_QUERY_PARAM = "playlist";

/** Longest `?playlist=` value read; real ids are far shorter. */
const MAX_PLAYLIST_QUERY_LENGTH = 200;

/**
 * My Playlists with one playlist selected (relative path). Unlike
 * {@link videoPlaylistSharePath} it works for private playlists too, because it
 * opens the signed-in user's own copy rather than a public snapshot. The same
 * query is kept in the address bar while that playlist is selected, so a
 * reload reopens it.
 *
 * @param id - Favorites, a pre-made or a user playlist id.
 */
export function videoPlaylistLibraryPath(id: string): string {
  return `/videos/favorites?${PLAYLIST_QUERY_PARAM}=${encodeURIComponent(id)}`;
}

/**
 * The playlist a `?playlist=` value names, or `null` when it names none this
 * device knows (yet — a playlist from another device appears once the account
 * merge lands). Unlike {@link resolvePlaylistSelection} it never falls back to
 * Favorites, so an unknown id does not change the user's selection.
 *
 * @param raw - The raw query value (`URLSearchParams.get` already decoded it).
 * @param userPlaylists - The user's own playlists on this device.
 */
export function playlistIdFromQuery(
  raw: string | null | undefined,
  userPlaylists: readonly VideoPlaylist[],
  followedChannels: readonly FollowedChannel[] = [],
): string | null {
  const id = raw?.trim();
  if (!id || id.length > MAX_PLAYLIST_QUERY_LENGTH) return null;
  if (id === FAVORITES_PLAYLIST_ID) return FAVORITES_PLAYLIST_ID;
  const selection = resolvePlaylistSelection(id, userPlaylists, followedChannels);
  return selection.kind === "favorites" ? null : selection.id;
}

/** A playlist the dropdown can select, whichever group it belongs to. */
export type PlaylistSelection =
  | { kind: "favorites"; id: typeof FAVORITES_PLAYLIST_ID; name: string }
  | { kind: "user"; id: string; name: string; playlist: VideoPlaylist }
  | { kind: "premade"; id: string; name: string; premade: PremadePlaylist }
  | { kind: "channel"; id: string; name: string; channel: FollowedChannel };

/** Outcome of an operation that can be refused. */
export type PlaylistResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Message shown when the limit blocks a new playlist. */
export const PLAYLIST_LIMIT_MESSAGE = `You can have up to ${MAX_USER_PLAYLISTS} playlists. Delete one to create another.`;

const EPOCH = new Date(0).toISOString();

/** Collapses runs of whitespace and trims, so "  My   list " reads "My list". */
export function normalizePlaylistName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Checks a proposed playlist name.
 *
 * Names must be non-empty after trimming, at most
 * {@link MAX_PLAYLIST_NAME_LENGTH} characters, and unique among the user's
 * playlists ignoring case. "Favorites" and the pre-made names are reserved so
 * a menu never lists two playlists that read the same.
 *
 * @param raw - What the user typed.
 * @param existing - The user's playlists.
 * @param ignoreId - A playlist being renamed, which may keep its own name.
 * @returns The normalized name, or a message explaining the refusal.
 */
export function validatePlaylistName(
  raw: string,
  existing: readonly Pick<VideoPlaylist, "id" | "name">[],
  ignoreId?: string,
): PlaylistResult<{ name: string }> {
  const name = normalizePlaylistName(raw);
  if (name === "") return { ok: false, error: "Enter a name for the playlist." };
  if (name.length > MAX_PLAYLIST_NAME_LENGTH) {
    return { ok: false, error: `Use ${MAX_PLAYLIST_NAME_LENGTH} characters or fewer.` };
  }
  const key = name.toLowerCase();
  if (key === FAVORITES_PLAYLIST_NAME.toLowerCase() || key === "my favorites" || premadePlaylistNames().includes(key)) {
    return { ok: false, error: `"${name}" is a reserved playlist name. Choose another.` };
  }
  if (existing.some((playlist) => playlist.id !== ignoreId && playlist.name.toLowerCase() === key)) {
    return { ok: false, error: `You already have a playlist named "${name}".` };
  }
  return { ok: true, name };
}

/**
 * Reads the user's playlists, tolerating whatever a browser or a merge left.
 *
 * Records without an id or a usable name are dropped; a repeated id keeps its
 * last copy; member lists are de-duplicated and capped; a missing timestamp is
 * the epoch rather than "now", so a read never reorders anything. Records that
 * a sync merge brought in over the cap are kept, not discarded — a user must
 * never lose a playlist to a limit — and only block *creating* more.
 *
 * @returns The playlists, oldest first.
 */
export function listUserPlaylists(): VideoPlaylist[] {
  return normalizePlaylists(readLocalRecords(VIDEO_PLAYLISTS_KEY));
}

/** The pure half of {@link listUserPlaylists}, for tests and the migration check. */
export function normalizePlaylists(entries: readonly unknown[]): VideoPlaylist[] {
  const byId = new Map<string, VideoPlaylist>();
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const name = typeof record.name === "string" ? normalizePlaylistName(record.name) : "";
    if (id === "" || id === FAVORITES_PLAYLIST_ID || name === "") continue;
    const videoIds = Array.isArray(record.videoIds)
      ? [...new Set(record.videoIds.filter((v): v is string => typeof v === "string" && v.trim() !== ""))].slice(
          0,
          MAX_VIDEOS_PER_PLAYLIST,
        )
      : [];
    const createdAt = typeof record.createdAt === "string" ? record.createdAt : EPOCH;
    byId.set(id, {
      id,
      name: name.slice(0, MAX_PLAYLIST_NAME_LENGTH),
      videoIds,
      createdAt,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : createdAt,
      isPublic: record.isPublic === true,
    });
  }
  return [...byId.values()];
}

/** Whether the user has reached {@link MAX_USER_PLAYLISTS}. */
export function isAtPlaylistLimit(playlists: readonly VideoPlaylist[] = listUserPlaylists()): boolean {
  return playlists.length >= MAX_USER_PLAYLISTS;
}

function newPlaylistId(): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return `pl_${random}`;
}

function persist(playlist: VideoPlaylist, all: VideoPlaylist[]): void {
  writeLocalRecords(VIDEO_PLAYLISTS_KEY, all);
  mirrorToolRecordSave(VIDEO_PLAYLISTS_KEY, playlist);
  // Keep the public snapshot in sync when the playlist is already shared.
  // A rejected rename pulls the playlist private again.
  if (playlist.isPublic) {
    void (async () => {
      const synced = await syncSharedPlaylist(playlist, { isPublic: true });
      if (!synced.ok && synced.code === "name_rejected") applyPublicFlag(playlist.id, false);
    })();
  }
}

/**
 * Upserts the server share snapshot. Used when publishing and when a public
 * playlist's name or members change. Returns the parsed JSON body on success.
 */
async function syncSharedPlaylist(
  playlist: VideoPlaylist,
  options: { isPublic?: boolean } = {},
): Promise<{ ok: true; playlist: VideoPlaylist } | { ok: false; error: string; code?: string; status: number }> {
  const isPublic = options.isPublic ?? !!playlist.isPublic;
  try {
    const response = await fetch(`/api/video-playlists/${encodeURIComponent(playlist.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: playlist.name,
        videoIds: playlist.videoIds,
        isPublic,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      playlist?: { isPublic?: boolean; name?: string; videoIds?: string[] };
    };
    if (!response.ok) {
      return {
        ok: false,
        error: typeof body.error === "string" ? body.error : "Couldn’t update the shared playlist.",
        code: typeof body.code === "string" ? body.code : undefined,
        status: response.status,
      };
    }
    return {
      ok: true,
      playlist: {
        ...playlist,
        isPublic: body.playlist?.isPublic === true,
        name: typeof body.playlist?.name === "string" ? body.playlist.name : playlist.name,
        videoIds: Array.isArray(body.playlist?.videoIds) ? body.playlist.videoIds : playlist.videoIds,
      },
    };
  } catch {
    return { ok: false, error: "Couldn’t reach the server to share this playlist.", status: 0 };
  }
}

async function deleteSharedPlaylistRemote(id: string): Promise<void> {
  try {
    await fetch(`/api/video-playlists/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch {
    // Local delete already succeeded; a stale public row is cleaned up next publish attempt.
  }
}

/** The prompt a guest sees when they make their first playlist. */
const PLAYLISTS_PROMPT = {
  feature: "video playlists",
  message:
    "Your playlists are saved in this browser only. Sign in to keep them on your account and open them on every device.",
};

/**
 * Creates a playlist.
 *
 * @param rawName - The name the user typed.
 * @param options - Injectable clock and id source, for tests.
 * @returns The new playlist and the full list, or why it was refused.
 */
export function createVideoPlaylist(
  rawName: string,
  options: { now?: () => Date; newId?: () => string } = {},
): PlaylistResult<{ playlist: VideoPlaylist; playlists: VideoPlaylist[] }> {
  const playlists = listUserPlaylists();
  if (isAtPlaylistLimit(playlists)) return { ok: false, error: PLAYLIST_LIMIT_MESSAGE };
  const valid = validatePlaylistName(rawName, playlists);
  if (!valid.ok) return valid;

  const stamp = (options.now ?? (() => new Date()))().toISOString();
  const playlist: VideoPlaylist = {
    id: (options.newId ?? newPlaylistId)(),
    name: valid.name,
    videoIds: [],
    createdAt: stamp,
    updatedAt: stamp,
    isPublic: false,
  };
  const next = [...playlists, playlist];
  persist(playlist, next);
  if (playlists.length === 0) requireSignIn(PLAYLISTS_PROMPT);
  return { ok: true, playlist, playlists: next };
}

/** Renames one of the user's playlists. Favorites and pre-made ones cannot be renamed. */
export function renameVideoPlaylist(
  id: string,
  rawName: string,
  now: () => Date = () => new Date(),
): PlaylistResult<{ playlist: VideoPlaylist; playlists: VideoPlaylist[] }> {
  const playlists = listUserPlaylists();
  const target = playlists.find((playlist) => playlist.id === id);
  if (!target) return { ok: false, error: "That playlist can't be renamed." };
  const valid = validatePlaylistName(rawName, playlists, id);
  if (!valid.ok) return valid;
  if (valid.name === target.name) return { ok: true, playlist: target, playlists };

  const playlist = { ...target, name: valid.name, updatedAt: now().toISOString() };
  const next = playlists.map((entry) => (entry.id === id ? playlist : entry));
  persist(playlist, next);
  return { ok: true, playlist, playlists: next };
}

function applyPublicFlag(id: string, isPublic: boolean): VideoPlaylist | null {
  const playlists = listUserPlaylists();
  const target = playlists.find((playlist) => playlist.id === id);
  if (!target) return null;
  const playlist = { ...target, isPublic };
  persistLocalOnly(playlist, playlists.map((entry) => (entry.id === id ? playlist : entry)));
  return playlist;
}

function persistLocalOnly(playlist: VideoPlaylist, all: VideoPlaylist[]): void {
  writeLocalRecords(VIDEO_PLAYLISTS_KEY, all);
  mirrorToolRecordSave(VIDEO_PLAYLISTS_KEY, playlist);
}

/**
 * Deletes one of the user's playlists. The videos stay in the library, and in
 * any other playlist; if it was selected the selection falls back to Favorites.
 */
export function deleteVideoPlaylist(id: string): PlaylistResult<{ playlists: VideoPlaylist[] }> {
  const playlists = listUserPlaylists();
  if (!playlists.some((playlist) => playlist.id === id)) {
    return { ok: false, error: "That playlist can't be deleted." };
  }
  const next = playlists.filter((playlist) => playlist.id !== id);
  writeLocalRecords(VIDEO_PLAYLISTS_KEY, next);
  mirrorToolRecordDelete(VIDEO_PLAYLISTS_KEY, id);
  void deleteSharedPlaylistRemote(id);
  if (readSelectedPlaylistId() === id) writeSelectedPlaylistId(FAVORITES_PLAYLIST_ID);
  return { ok: true, playlists: next };
}

/**
 * Publishes or unpublishes a user playlist.
 *
 * Publishing asks the server to LLM-check the name; only a pass sets
 * `isPublic`. Unpublishing is immediate. Guests must sign in first.
 */
export async function setVideoPlaylistPublic(
  id: string,
  isPublic: boolean,
): Promise<PlaylistResult<{ playlist: VideoPlaylist; playlists: VideoPlaylist[] }>> {
  const playlists = listUserPlaylists();
  const target = playlists.find((playlist) => playlist.id === id);
  if (!target) return { ok: false, error: "That playlist no longer exists." };

  if (!isPublic) {
    const synced = await syncSharedPlaylist(target, { isPublic: false });
    if (!synced.ok && synced.status !== 404 && synced.status !== 0) {
      // Still clear the local flag if the row was never created.
      if (synced.status !== 401) {
        /* fall through to local unpublish for offline / missing row */
      }
    }
    const playlist = { ...target, isPublic: false };
    const next = playlists.map((entry) => (entry.id === id ? playlist : entry));
    persistLocalOnly(playlist, next);
    return { ok: true, playlist, playlists: next };
  }

  requireSignIn(PLAYLISTS_PROMPT);
  const synced = await syncSharedPlaylist(target, { isPublic: true });
  if (!synced.ok) {
    return { ok: false, error: synced.error };
  }
  const playlist = { ...target, isPublic: true };
  const next = playlists.map((entry) => (entry.id === id ? playlist : entry));
  persistLocalOnly(playlist, next);
  return { ok: true, playlist, playlists: next };
}

/**
 * Puts a video in, or takes it out of, Favorites or one of the user's playlists.
 *
 * Favorites goes through the existing favourite store (so its guest prompt and
 * account mirroring are unchanged); a pre-made playlist refuses the write.
 *
 * @param playlistId - {@link FAVORITES_PLAYLIST_ID} or a user playlist id.
 * @param videoId - The video.
 * @param member - Whether it should be in the playlist afterwards.
 */
export function setVideoInPlaylist(
  playlistId: string,
  videoId: string,
  member: boolean,
  now: () => Date = () => new Date(),
): PlaylistResult<{ changed: boolean }> {
  if (findPremadePlaylist(playlistId)) {
    return { ok: false, error: "Pre-made playlists are read-only." };
  }
  if (playlistId === FAVORITES_PLAYLIST_ID) {
    const has = listVideoFavorites().some((favorite) => favorite.videoId === videoId);
    if (has === member) return { ok: true, changed: false };
    toggleVideoFavorite(videoId, now);
    return { ok: true, changed: true };
  }

  const playlists = listUserPlaylists();
  const target = playlists.find((playlist) => playlist.id === playlistId);
  if (!target) return { ok: false, error: "That playlist no longer exists." };
  const has = target.videoIds.includes(videoId);
  if (has === member) return { ok: true, changed: false };
  if (member && target.videoIds.length >= MAX_VIDEOS_PER_PLAYLIST) {
    return { ok: false, error: `A playlist holds up to ${MAX_VIDEOS_PER_PLAYLIST} videos.` };
  }

  const playlist: VideoPlaylist = {
    ...target,
    videoIds: member ? [...target.videoIds, videoId] : target.videoIds.filter((id) => id !== videoId),
    updatedAt: now().toISOString(),
  };
  persist(playlist, playlists.map((entry) => (entry.id === playlistId ? playlist : entry)));
  return { ok: true, changed: true };
}

/** The ids of every playlist (Favorites included) that holds a video. */
export function playlistIdsContaining(videoId: string): string[] {
  const ids: string[] = [];
  if (listVideoFavorites().some((favorite) => favorite.videoId === videoId)) ids.push(FAVORITES_PLAYLIST_ID);
  for (const playlist of listUserPlaylists()) {
    if (playlist.videoIds.includes(videoId)) ids.push(playlist.id);
  }
  return ids;
}

/**
 * Resolves a stored id to a playlist or followed channel, falling back to
 * Favorites for an id that no longer exists (deleted on another device, say).
 *
 * @param id - Stored selection id.
 * @param userPlaylists - The user's own playlists on this device.
 * @param followedChannels - Channels the user follows (optional for callers
 *   that only care about playlists).
 */
export function resolvePlaylistSelection(
  id: string | null | undefined,
  userPlaylists: readonly VideoPlaylist[],
  followedChannels: readonly FollowedChannel[] = [],
): PlaylistSelection {
  const premade = findPremadePlaylist(id);
  if (premade) return { kind: "premade", id: premade.id, name: premade.name, premade };
  const playlist = id ? userPlaylists.find((entry) => entry.id === id) : undefined;
  if (playlist) return { kind: "user", id: playlist.id, name: playlist.name, playlist };
  const channel = id ? followedChannels.find((entry) => entry.id === id) : undefined;
  if (channel) return { kind: "channel", id: channel.id, name: channel.name, channel };
  return { kind: "favorites", id: FAVORITES_PLAYLIST_ID, name: FAVORITES_PLAYLIST_NAME };
}

/** The library filters that make up a pre-made playlist's or channel's query. */
export interface PlaylistQuery {
  /** Keep only Greatest of All-Time top picks. */
  topPicksOnly?: true;
  /** Keep only one division's rounds. */
  style?: DebateStyle;
  /** Keep only one lecture category. */
  categoryKey?: string;
  /** Restrict to lectures. */
  source?: "lecture";
  /** Fixes the order, whatever the page's sort. */
  sort?: "Views";
  /**
   * Exact channel display name (case-insensitive). Used for followed channels
   * so the feed matches the badge click without free-text false positives.
   */
  channel?: string;
}

/** What the video feed needs to list a playlist. */
export interface PlaylistFeed {
  /** An id allow-list, or `null` when the playlist is a query instead. */
  ids: string[] | null;
  /** The query for a pre-made playlist, or `null` for an id list. */
  query: PlaylistQuery | null;
  /** The most videos the playlist lists, or `null` for no cap. */
  limit: number | null;
}

/**
 * Turns the selected playlist into feed filters.
 *
 * Playlists with a cap (the "Top 10" and "300" ones) are ordered by view count
 * so that the first `limit` videos are the right ones.
 *
 * @param selection - The playlist being shown.
 * @param favoriteIds - The current favourites (Favorites' members).
 */
export function resolvePlaylistFeed(selection: PlaylistSelection, favoriteIds: Iterable<string>): PlaylistFeed {
  if (selection.kind === "favorites") return { ids: [...favoriteIds], query: null, limit: null };
  if (selection.kind === "user") return { ids: [...selection.playlist.videoIds], query: null, limit: null };
  if (selection.kind === "channel") {
    return { ids: null, query: { channel: selection.channel.name }, limit: null };
  }
  const { premade } = selection;
  const limit = premade.limit ?? null;
  if (premade.videoIds) {
    return { ids: limit ? premade.videoIds.slice(0, limit) : [...premade.videoIds], query: null, limit };
  }
  const query: PlaylistQuery = {};
  if (premade.kind === "division") {
    query.topPicksOnly = true;
    query.style = premade.style;
  } else if (premade.kind === "lecture-category") {
    query.source = "lecture";
    query.categoryKey = premade.categoryKey;
    query.sort = "Views";
  } else {
    query.topPicksOnly = true;
    query.sort = "Views";
  }
  return { ids: null, query, limit };
}

/** The stored selection, or Favorites when nothing valid is stored. */
export function readSelectedPlaylistId(): string {
  if (typeof localStorage === "undefined") return FAVORITES_PLAYLIST_ID;
  try {
    return localStorage.getItem(VIDEO_SELECTED_PLAYLIST_KEY) || FAVORITES_PLAYLIST_ID;
  } catch {
    return FAVORITES_PLAYLIST_ID;
  }
}

/** Remembers the selection on this device and tells mounted panels in this tab. */
export function writeSelectedPlaylistId(id: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(VIDEO_SELECTED_PLAYLIST_KEY, id);
  } catch {
    return;
  }
  notifyLocalRecordChange(VIDEO_SELECTED_PLAYLIST_KEY, id);
}
