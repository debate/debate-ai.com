/**
 * @fileoverview Keeps My Playlists (`/videos/favorites`) selection aligned with
 * `?playlist=<id>`. A link or reload opens the named playlist (including a
 * private one, which has no page of its own), and picking a playlist from the
 * dropdown leaves that id in the URL so the next reload restores it.
 *
 * An id this device does not know yet is left in place and retried when the
 * playlists change while the account pull is still running (`pullStatus` is
 * `"pending"`), since a playlist made on another device only arrives with the
 * account merge after sign-in. While that wait is open the URL is not
 * overwritten, so the deep link is not lost.
 *
 * Once the pull has finished (or there is no account to read) an id that is
 * still unknown — a deleted playlist, a link from another account — is given
 * up on: the hook reports it as `missingId` so the page can say so, and the
 * URL goes back to the playlist actually shown. The note lasts until it is
 * dismissed, another playlist is picked or another link resolves — or until
 * the playlist it names arrives after all (another tab, a later sync), which
 * opens it.
 *
 * @module hooks/usePlaylistFromQuery
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolRecordPullStatus } from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state";
import type { FollowedChannel } from "../state/videoFollowedChannels";
import { playlistIdFromQuery, type VideoPlaylist } from "../state/videoPlaylists";

/** A stable default, so the effect doesn't re-run on every render. */
const NO_FOLLOWED_CHANNELS: readonly FollowedChannel[] = [];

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
  /**
   * Where the account pull of the playlists and followed channels stands
   * (`useToolRecordPullStatus`). An unknown id is waited for while it is
   * `"pending"` and given up on otherwise. Defaults to `"pending"`: without
   * the signal the hook waits, as it always did.
   */
  pullStatus?: ToolRecordPullStatus;
  /** Selects a playlist or followed channel (writes the stored selection). */
  select: (id: string) => void;
  /**
   * Writes `?playlist=<id>` (or clears it). Called when the shown playlist
   * should be reflected in the URL after any pending deep link has resolved.
   */
  writeUrl: (id: string) => void;
}

/** What {@link usePlaylistFromQuery} reports about the link. */
export interface PlaylistLinkState {
  /** The linked id while it is still being looked for in the account, else `null`. */
  pendingId: string | null;
  /** The linked id that was given up on (not on this device or in the account), else `null`. */
  missingId: string | null;
  /** Whether the account was read before giving up on {@link missingId}. */
  missingChecked: boolean;
  /**
   * Hides the missing note until another link is given up on. Picking another
   * playlist also hides it.
   */
  dismissMissing: () => void;
}

/**
 * Selects the playlist a `?playlist=` link names, then keeps the parameter in
 * sync with later dropdown picks so reloads reopen the same playlist.
 *
 * @param options - See {@link PlaylistFromQueryOptions}.
 * @returns The link's lookup state, for the page's status note.
 */
export function usePlaylistFromQuery({
  raw,
  enabled,
  selectedId,
  userPlaylists,
  followedChannels = NO_FOLLOWED_CHANNELS,
  pullStatus = "pending",
  select,
  writeUrl,
}: PlaylistFromQueryOptions): PlaylistLinkState {
  const appliedRef = useRef<string | null>(null);
  const selectRef = useRef(select);
  const writeUrlRef = useRef(writeUrl);
  selectRef.current = select;
  writeUrlRef.current = writeUrl;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [missing, setMissing] = useState<{ id: string; checked: boolean; shownId: string } | null>(null);

  useEffect(() => {
    if (!enabled) {
      appliedRef.current = null;
      setPendingId(null);
      return;
    }

    const trimmed = raw?.trim() ?? "";
    if (trimmed) {
      if (appliedRef.current !== raw) {
        const id = playlistIdFromQuery(raw, userPlaylists, followedChannels);
        if (!id) {
          if (pullStatus === "pending") {
            setPendingId(trimmed);
            return;
          }
          // The account has been read (or can't be): this id isn't coming.
          // Stop waiting, say so, and let the URL show the actual selection.
          appliedRef.current = raw;
          setPendingId(null);
          setMissing({ id: trimmed, checked: pullStatus === "checked", shownId: selectedId });
        } else {
          appliedRef.current = raw;
          setPendingId(null);
          if (id !== selectedId) {
            // A link that changes the playlist replaces an earlier missing
            // note. One naming the shown playlist — including the URL this
            // hook just wrote back after giving up — leaves the note alone.
            setMissing(null);
            selectRef.current(id);
            return;
          }
        }
      }
    } else {
      appliedRef.current = null;
      setPendingId(null);
    }

    if (raw !== selectedId) {
      writeUrlRef.current(selectedId);
    }
  }, [enabled, raw, selectedId, userPlaylists, followedChannels, pullStatus]);

  const dismissMissing = useCallback(() => setMissing(null), []);

  // The note belongs to the playlist shown when the link was given up on; a
  // later pick from the dropdown is the user moving on, so it goes away.
  const showMissing = enabled && missing !== null && missing.shownId === selectedId;

  // A given-up playlist can still turn up — another tab makes or restores it,
  // or a later sync brings it in. While its note is showing, open it instead
  // of leaving a note that is no longer true. The effect above then writes it
  // into the URL, since the selection changed.
  const lateId = showMissing ? playlistIdFromQuery(missing.id, userPlaylists, followedChannels) : null;
  useEffect(() => {
    if (!lateId) return;
    setMissing(null);
    if (lateId !== selectedId) selectRef.current(lateId);
  }, [lateId, selectedId]);
  return {
    pendingId: enabled ? pendingId : null,
    missingId: showMissing ? missing.id : null,
    missingChecked: missing?.checked ?? false,
    dismissMissing,
  };
}
