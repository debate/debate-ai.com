/**
 * @fileoverview Keeps My Playlists (`/videos/favorites`) selection aligned with
 * `?playlist=<id>`. A link or reload opens the named playlist (including a
 * private one, which has no page of its own), and picking a playlist from the
 * dropdown leaves that id in the URL so the next reload restores it.
 *
 * An id this device does not know yet is left in place and retried when the
 * playlists change, since a playlist made on another device only arrives with
 * the account merge after sign-in. While that wait is open the URL is not
 * overwritten, so the deep link is not lost.
 *
 * @module hooks/usePlaylistFromQuery
 */

import { useEffect, useRef } from "react";
import type { FollowedChannel } from "../state/videoFollowedChannels";
import { playlistIdFromQuery, type VideoPlaylist } from "../state/videoPlaylists";

/** Options for {@link usePlaylistFromQuery}. */
export interface PlaylistFromQueryOptions {
  /** The raw `?playlist=` value, or `null` when the URL has none. */
  raw: string | null;
  /** Only My Playlists acts on the link; other listings ignore it. */
  enabled: boolean;
  /** The playlist currently shown (local selection). */
  selectedId: string;
  /** The user's own playlists on this device. */
  userPlaylists: readonly VideoPlaylist[];
  /** Channels the user follows on this device. */
  followedChannels?: readonly FollowedChannel[];
  /** Selects a playlist or followed channel (writes the stored selection). */
  select: (id: string) => void;
  /**
   * Writes `?playlist=<id>` (or clears it). Called when the shown playlist
   * should be reflected in the URL after any pending deep link has resolved.
   */
  writeUrl: (id: string) => void;
}

/**
 * Selects the playlist a `?playlist=` link names, then keeps the parameter in
 * sync with later dropdown picks so reloads reopen the same playlist.
 *
 * @param options - See {@link PlaylistFromQueryOptions}.
 */
export function usePlaylistFromQuery({
  raw,
  enabled,
  selectedId,
  userPlaylists,
  followedChannels = [],
  select,
  writeUrl,
}: PlaylistFromQueryOptions): void {
  const appliedRef = useRef<string | null>(null);
  const selectRef = useRef(select);
  const writeUrlRef = useRef(writeUrl);
  selectRef.current = select;
  writeUrlRef.current = writeUrl;

  useEffect(() => {
    if (!enabled) {
      appliedRef.current = null;
      return;
    }

    const trimmed = raw?.trim() ?? "";
    if (trimmed) {
      if (appliedRef.current !== raw) {
        const id = playlistIdFromQuery(raw, userPlaylists, followedChannels);
        if (!id) return;
        appliedRef.current = raw;
        if (id !== selectedId) {
          selectRef.current(id);
          return;
        }
      }
    } else {
      appliedRef.current = null;
    }

    if (raw !== selectedId) {
      writeUrlRef.current(selectedId);
    }
  }, [enabled, raw, selectedId, userPlaylists, followedChannels]);
}
