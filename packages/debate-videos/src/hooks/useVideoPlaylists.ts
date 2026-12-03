/**
 * @fileoverview React binding for the playlist stores.
 *
 * Every consumer — the playlist manager, the add-to-playlist dialogs and the
 * page that lists the selected playlist — reads one shared snapshot built from
 * the three `localStorage` keys involved, through `useSyncExternalStore`. A
 * single `storage` listener serves all of them: this tab's own mutators
 * dispatch the event by hand (see `localRecordStore`), other tabs get the real
 * one, and an account merge on sign-in writes through the same keys, so a
 * playlist created on another device appears without a reload.
 *
 * @module hooks/useVideoPlaylists
 */

import { useMemo, useSyncExternalStore } from "react";
import { PREMADE_PLAYLISTS, type PremadePlaylist } from "../data/premade-playlists";
import { VIDEO_FAVORITES_KEY } from "../state/videoLibrary";
import {
  VIDEO_PLAYLISTS_KEY,
  VIDEO_SELECTED_PLAYLIST_KEY,
  createVideoPlaylist,
  deleteVideoPlaylist,
  isAtPlaylistLimit,
  listUserPlaylists,
  readSelectedPlaylistId,
  renameVideoPlaylist,
  resolvePlaylistSelection,
  setVideoInPlaylist,
  setVideoPlaylistPublic,
  writeSelectedPlaylistId,
  type PlaylistSelection,
  type VideoPlaylist,
} from "../state/videoPlaylists";
import { listVideoFavorites } from "../state/videoLibrary";

interface PlaylistsSnapshot {
  userPlaylists: VideoPlaylist[];
  favoriteIds: string[];
  selectedId: string;
  /** Every video in Favorites or a user playlist, for the cheap "in any playlist" check. */
  memberIds: ReadonlySet<string>;
}

const EMPTY_SNAPSHOT: PlaylistsSnapshot = {
  userPlaylists: [],
  favoriteIds: [],
  selectedId: "favorites",
  memberIds: new Set(),
};

const WATCHED_KEYS = new Set<string | null>([
  null,
  VIDEO_PLAYLISTS_KEY,
  VIDEO_FAVORITES_KEY,
  VIDEO_SELECTED_PLAYLIST_KEY,
]);

const listeners = new Set<() => void>();
let cached: { signature: string; snapshot: PlaylistsSnapshot } | null = null;

function rawSignature(): string {
  if (typeof localStorage === "undefined") return "";
  try {
    return [VIDEO_PLAYLISTS_KEY, VIDEO_FAVORITES_KEY, VIDEO_SELECTED_PLAYLIST_KEY]
      .map((key) => localStorage.getItem(key) ?? "")
      .join("\u0000");
  } catch {
    return "";
  }
}

function getSnapshot(): PlaylistsSnapshot {
  const signature = rawSignature();
  if (cached && cached.signature === signature) return cached.snapshot;
  const userPlaylists = listUserPlaylists();
  const favoriteIds = listVideoFavorites().map((favorite) => favorite.videoId);
  const snapshot: PlaylistsSnapshot = {
    userPlaylists,
    favoriteIds,
    selectedId: readSelectedPlaylistId(),
    memberIds: new Set([...favoriteIds, ...userPlaylists.flatMap((playlist) => playlist.videoIds)]),
  };
  cached = { signature, snapshot };
  return snapshot;
}

function onStorage(event: StorageEvent): void {
  if (!WATCHED_KEYS.has(event.key)) return;
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** What {@link useVideoPlaylists} returns. */
export interface VideoPlaylistsApi {
  /** The user's own playlists, oldest first (Favorites not included). */
  userPlaylists: VideoPlaylist[];
  /** The read-only pre-made playlists. */
  premade: readonly PremadePlaylist[];
  /** Member ids of Favorites. */
  favoriteIds: string[];
  /** The playlist the page shows. */
  selected: PlaylistSelection;
  /** Whether the user has hit the playlist limit. */
  atLimit: boolean;
  select: (id: string) => void;
  create: typeof createVideoPlaylist;
  rename: typeof renameVideoPlaylist;
  remove: typeof deleteVideoPlaylist;
  /** Adds or removes a video from Favorites or a user playlist. */
  setMembership: typeof setVideoInPlaylist;
  /** Publishes or unpublishes a user playlist (LLM name check on publish). */
  setPublic: typeof setVideoPlaylistPublic;
}

/**
 * The playlists, the current selection and the actions that change them.
 *
 * @returns See {@link VideoPlaylistsApi}.
 */
export function useVideoPlaylists(): VideoPlaylistsApi {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_SNAPSHOT);
  return useMemo<VideoPlaylistsApi>(
    () => ({
      userPlaylists: snapshot.userPlaylists,
      premade: PREMADE_PLAYLISTS,
      favoriteIds: snapshot.favoriteIds,
      selected: resolvePlaylistSelection(snapshot.selectedId, snapshot.userPlaylists),
      atLimit: isAtPlaylistLimit(snapshot.userPlaylists),
      select: writeSelectedPlaylistId,
      create: createVideoPlaylist,
      rename: renameVideoPlaylist,
      remove: deleteVideoPlaylist,
      setMembership: setVideoInPlaylist,
      setPublic: setVideoPlaylistPublic,
    }),
    [snapshot],
  );
}

/**
 * Whether a video is in any playlist, Favorites included. Drives the filled
 * state of the "add to playlist" buttons; every button shares the one snapshot,
 * so a card costs a set lookup rather than a storage read.
 *
 * @param videoId - The video to look for.
 * @returns `true` when Favorites or a user playlist holds it.
 */
export function useIsVideoInAnyPlaylist(videoId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => getSnapshot().memberIds.has(videoId),
    () => false,
  );
}
