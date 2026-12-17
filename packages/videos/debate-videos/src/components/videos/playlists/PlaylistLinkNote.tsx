/**
 * @fileoverview The status line above My Playlists for a `?playlist=<id>` link
 * that hasn't opened: "looking in your account…" while the account pull runs,
 * then — when the id never arrived (a deleted playlist, a link from another
 * account) — why it didn't open, with a Dismiss button. Renders nothing when
 * the link opened or there was none. State comes from `usePlaylistFromQuery`.
 *
 * @module components/playlists/PlaylistLinkNote
 */

"use client"

import { Button } from "../../../ui/primitives/button"
import type { PlaylistLinkState } from "../../../hooks/usePlaylistFromQuery"

/** Props for {@link PlaylistLinkNote}. */
export interface PlaylistLinkNoteProps {
  link: PlaylistLinkState
  className?: string
}

/**
 * The note's text, or `null` when there is nothing to say.
 *
 * @param link - The link's lookup state.
 */
export function playlistLinkNoteText(link: Pick<PlaylistLinkState, "pendingId" | "missingId" | "missingChecked">):
  | string
  | null {
  if (link.pendingId) return "Looking for the linked playlist in your account…"
  if (!link.missingId) return null
  return link.missingChecked
    ? "The linked playlist isn't on this device or in your account. It may have been deleted, or the link is from another account."
    : "The linked playlist isn't on this device, and your account couldn't be checked (signed out or offline). Sign in to open a playlist from another device."
}

/** The status note for a `?playlist=` link that hasn't opened. */
export function PlaylistLinkNote({ link, className }: PlaylistLinkNoteProps) {
  const text = playlistLinkNoteText(link)
  if (!text) return null
  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground ${className ?? ""}`}
    >
      <p>{text}</p>
      {link.missingId && !link.pendingId ? (
        <Button type="button" variant="ghost" size="sm" onClick={link.dismissMissing}>
          Dismiss
        </Button>
      ) : null}
    </div>
  )
}
