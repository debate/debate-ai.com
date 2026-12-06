/**
 * @fileoverview Opens the playlist a `?playlist=<id>` link names on My
 * Playlists (`/videos/favorites`). It is how a link (the shared playlist page's
 * owner link, for one) opens a single playlist, including a private one, which
 * has no page of its own.
 *
 * The id is applied once per link: after that the dropdown is the user's again,
 * and the caller strips the parameter so a reload does not undo a later pick.
 * An id this device does not know yet is left in place and retried when the
 * playlists change, since a playlist made on another device only arrives with
 * the account merge after sign-in.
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
  /** The user's own playlists on this device. */
  userPlaylists: readonly VideoPlaylist[];
  /** Channels the user follows on this device. */
  followedChannels?: readonly FollowedChannel[];
  /** Selects a playlist or followed channel (writes the stored selection). */
  select: (id: string) => void;
  /** Called once the link's playlist is selected, to drop the parameter. */
  onApplied: () => void;
}

/**
 * Selects the playlist a `?playlist=` link names, once per link.
 *
 * @param options - See {@link PlaylistFromQueryOptions}.
 */
export function usePlaylistFromQuery({
  raw,
  enabled,
  userPlaylists,
  followedChannels = [],
  select,
  onApplied,
}: PlaylistFromQueryOptions): void {
  const appliedRef = useRef<string | null>(null);
  const selectRef = useRef(select);
  const onAppliedRef = useRef(onApplied);
  selectRef.current = select;
  onAppliedRef.current = onApplied;

  useEffect(() => {
    if (!enabled || raw === null || appliedRef.current === raw) return;
    const id = playlistIdFromQuery(raw, userPlaylists, followedChannels);
    if (!id) return;
    appliedRef.current = raw;
    selectRef.current(id);
    onAppliedRef.current();
  }, [enabled, raw, userPlaylists, followedChannels]);
}
