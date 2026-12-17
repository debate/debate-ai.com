/**
 * @fileoverview "Add to playlist" for one video: a trigger (drawn by the
 * caller, so each surface keeps its own button look) that opens a dropdown
 * listing Favorites and the user's own playlists — plus "Add to queue" and
 * "Autoplay next video when this ends" when the caller wires them — plus Next
 * / Previous video on the watch page — and a way to make a new playlist and
 * put the video straight into it.
 *
 * Favorites is the default playlist and the only way to star a video: it is the
 * first playlist row, marked with a star that fills while the video is in it,
 * and its checkbox writes the same favorites list the old standalone star did.
 * Pre-made playlists are not listed because they are read-only.
 *
 * On the watch page the same menu also follows / unfollows the video's
 * channel (so Follow is not a standalone toolbar control).
 *
 * A hand-rolled menu rather than a Dialog: the package has no menu primitive,
 * and the same pattern already powers the watch toolbar's copy-format control.
 *
 * @module components/playlists/AddToPlaylistButton
 */

"use client"

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Button } from "../../../ui/primitives/button"
import { Input } from "../../../ui/primitives/input"
import { Bell, BellOff, Check, ListVideo, RotateCcw, SkipBack, SkipForward, Star } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import {
  useIsChannelFollowed,
  useIsVideoInAnyPlaylist,
  useVideoPlaylists,
} from "../../../hooks/useVideoPlaylists"
import { useVideoPlayerStore } from "../../../state/videoPlayerStore"
import {
  FAVORITES_PLAYLIST_ID,
  FAVORITES_PLAYLIST_NAME,
  MAX_PLAYLIST_NAME_LENGTH,
  PLAYLIST_LIMIT_MESSAGE,
} from "../../../state/videoPlaylists"

/** Label shared by the menu row and the old toolbar tooltip. */
export const AUTOPLAY_NEXT_LABEL = "Autoplay next video when this ends"

/** The trigger's accessible name and tooltip, which also say whether the video is saved. */
export function addToPlaylistLabel(inPlaylist: boolean): string {
  return inPlaylist ? "Add to playlist (in a playlist)" : "Add to playlist"
}

/** Horizontal anchor of a hand-rolled dropdown relative to its trigger. */
export type PlaylistMenuAlign = "start" | "end"

/** Props for {@link AddToPlaylistMenu}. */
interface AddToPlaylistMenuProps {
  videoId: string
  videoTitle?: string
  menuId: string
  /** When given with {@link AddToPlaylistMenuProps.onAddToQueue}, the menu leads with the queue action. */
  isInQueue?: boolean
  onAddToQueue?: () => void
  /**
   * When non-empty, the menu offers Follow / Unfollow for this channel (watch
   * page). Cards keep a standalone bell instead.
   */
  channelName?: string
  /**
   * `end` right-aligns the panel to the trigger so a watch-toolbar control
   * near the viewport edge does not clip labels. Cards keep the default
   * `start`.
   */
  align?: PlaylistMenuAlign
  /**
   * Watch-page next/previous navigation. Left out on cards. When given, the
   * rows appear after Autoplay; `disabled` greys them out with no neighbor.
   */
  nextVideo?: { onSelect: () => void; disabled?: boolean }
  previousVideo?: { onSelect: () => void; disabled?: boolean }
  onRequestClose: () => void
}

/**
 * The dropdown body: optional queue row, autoplay-next toggle, optional
 * follow-channel toggle, checkbox per playlist, and create form. Mounted only
 * while open so closed rows cost nothing.
 */
export function AddToPlaylistMenu({
  videoId,
  videoTitle,
  menuId,
  isInQueue = false,
  onAddToQueue,
  channelName,
  align = "start",
  nextVideo,
  previousVideo,
  onRequestClose,
}: AddToPlaylistMenuProps) {
  const playlists = useVideoPlaylists()
  const autoplay = useVideoPlayerStore((state) => state.autoplay)
  const setAutoplay = useVideoPlayerStore((state) => state.setAutoplay)
  const channel = channelName?.trim() ?? ""
  const channelFollowed = useIsChannelFollowed(channel)
  const [newName, setNewName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const inputId = useId()
  const errorId = useId()

  const favoriteSet = new Set(playlists.favoriteIds)
  const choices = [
    { id: FAVORITES_PLAYLIST_ID, name: FAVORITES_PLAYLIST_NAME, member: favoriteSet.has(videoId) },
    ...playlists.userPlaylists.map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      member: playlist.videoIds.includes(videoId),
    })),
  ]

  function toggle(id: string, member: boolean) {
    const result = playlists.setMembership(id, videoId, member)
    setError(result.ok ? null : result.error)
  }

  function createAndAdd(event: FormEvent) {
    event.preventDefault()
    const created = playlists.create(newName)
    if (!created.ok) {
      setError(created.error)
      return
    }
    const added = playlists.setMembership(created.playlist.id, videoId, true)
    if (!added.ok) {
      setError(added.error)
      return
    }
    setNewName("")
    setError(null)
  }

  const followDisabled = Boolean(channel) && !channelFollowed && playlists.atChannelLimit
  const followLabel = channelFollowed ? `Unfollow ${channel}` : `Follow ${channel}`

  return (
    <div
      id={menuId}
      role="menu"
      aria-label={videoTitle ? `Add “${videoTitle}” to playlist` : "Add to playlist"}
      className={cn(
        "absolute top-full z-50 mt-1 w-72 rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
        align === "end" ? "right-0" : "left-0",
      )}
    >
      {onAddToQueue && (
        <button
          type="button"
          role="menuitem"
          disabled={isInQueue}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            if (isInQueue) return
            onAddToQueue()
            onRequestClose()
          }}
        >
          <ListVideo className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate">{isInQueue ? "In queue" : "Add to queue"}</span>
          {isInQueue && <Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
        </button>
      )}

      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={autoplay}
        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
        onClick={() => setAutoplay(!autoplay)}
      >
        <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-left leading-snug">{AUTOPLAY_NEXT_LABEL}</span>
        <span
          aria-hidden="true"
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-muted-foreground/50"
        >
          {autoplay && <Check className="h-3 w-3" />}
        </span>
      </button>

      {nextVideo && (
        <button
          type="button"
          role="menuitem"
          aria-label="Next video"
          disabled={nextVideo.disabled}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            if (nextVideo.disabled) return
            nextVideo.onSelect()
            onRequestClose()
          }}
        >
          <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate">Next video</span>
        </button>
      )}

      {previousVideo && (
        <button
          type="button"
          role="menuitem"
          aria-label="Previous video"
          disabled={previousVideo.disabled}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            if (previousVideo.disabled) return
            previousVideo.onSelect()
            onRequestClose()
          }}
        >
          <SkipBack className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate">Previous video</span>
        </button>
      )}

      {channel && (
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={channelFollowed}
          aria-label={followLabel}
          data-testid="follow-channel"
          data-followed={channelFollowed ? "true" : "false"}
          disabled={followDisabled}
          title={followDisabled ? "Channel follow limit reached" : followLabel}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            if (followDisabled) return
            playlists.setChannelFollowed(channel, !channelFollowed)
          }}
        >
          {channelFollowed ? (
            <BellOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1 truncate">{followLabel}</span>
          <span
            aria-hidden="true"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-muted-foreground/50"
          >
            {channelFollowed && <Check className="h-3 w-3" />}
          </span>
        </button>
      )}

      <div role="separator" className="my-1 h-px bg-border" />

      <fieldset className="grid max-h-60 gap-0.5 overflow-y-auto">        <legend className="sr-only">Playlists</legend>
        {choices.map((choice) => {
          const isFavorites = choice.id === FAVORITES_PLAYLIST_ID
          const hintId = `${inputId}-favorites-hint`
          return (
            <div key={choice.id} className={cn(isFavorites && "mb-0.5 border-b pb-0.5")}>
              <label
                role="menuitemcheckbox"
                aria-checked={choice.member}
                className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={choice.member}
                  aria-describedby={isFavorites ? hintId : undefined}
                  onChange={(event) => toggle(choice.id, event.target.checked)}
                />
                {isFavorites && (
                  <Star
                    aria-hidden="true"
                    data-favorite={choice.member ? "true" : "false"}
                    className={cn(
                      "h-4 w-4 shrink-0",
                      choice.member ? "fill-current text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                    )}
                  />
                )}
                <span className="truncate">{choice.name}</span>
              </label>
              {isFavorites && (
                <p id={hintId} className="pl-[2.375rem] pr-2 pb-1 text-xs text-muted-foreground">
                  {choice.member ? "In My Favorites. " : "Star to add to My Favorites. "}
                  Your default playlist.
                </p>
              )}
            </div>
          )
        })}
      </fieldset>

      <div role="separator" className="my-1 h-px bg-border" />

      {playlists.atLimit ? (
        <p role="status" className="px-2 py-1.5 text-sm text-amber-700 dark:text-amber-400">
          {PLAYLIST_LIMIT_MESSAGE}
        </p>
      ) : (
        <form onSubmit={createAndAdd} className="grid gap-1.5 px-2 py-1.5" noValidate>
          <label htmlFor={inputId} className="text-sm font-medium">
            New playlist
          </label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              value={newName}
              maxLength={MAX_PLAYLIST_NAME_LENGTH}
              placeholder="Playlist name"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => {
                setNewName(event.target.value)
                if (error) setError(null)
              }}
              onKeyDown={(event) => {
                // Keep typing from closing the menu via document listeners.
                event.stopPropagation()
              }}
            />
            <Button type="submit" variant="outline" size="sm">
              Create and add
            </Button>
          </div>
        </form>
      )}

      {error && (
        <p id={errorId} role="alert" className="px-2 pb-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** Props for {@link AddToPlaylistButton}. */
interface AddToPlaylistButtonProps {
  videoId: string
  videoTitle?: string
  /**
   * When given with {@link AddToPlaylistButtonProps.onAddToQueue}, the dropdown
   * leads with an Add to queue / In queue row so the queue control shares this
   * icon instead of sitting beside it.
   */
  isInQueue?: boolean
  onAddToQueue?: () => void
  /**
   * When non-empty, the dropdown includes Follow / Unfollow for this channel.
   * Used on the watch page; video cards keep a standalone bell instead.
   */
  channelName?: string
  /**
   * Watch-toolbar uses `end` so the panel stays inside the viewport; cards
   * leave the default `start`.
   */
  menuAlign?: PlaylistMenuAlign
  /**
   * Watch-page next/previous rows after Autoplay. Cards leave these out.
   */
  nextVideo?: { onSelect: () => void; disabled?: boolean }
  previousVideo?: { onSelect: () => void; disabled?: boolean }
  /**
   * Draws the trigger; `toggle` opens or closes the menu and `inPlaylist` says
   * whether the video is already in Favorites or any other playlist, so the
   * button can show it. `open` is the current menu state for `aria-expanded`.
   */
  renderTrigger: (
    toggle: () => void,
    state: { inPlaylist: boolean; open: boolean; menuId: string },
  ) => ReactNode
}

/**
 * A caller-styled trigger plus the dropdown it opens.
 *
 * @param props - See {@link AddToPlaylistButtonProps}.
 */
export function AddToPlaylistButton({
  videoId,
  videoTitle,
  isInQueue,
  onAddToQueue,
  channelName,
  menuAlign = "start",
  nextVideo,
  previousVideo,
  renderTrigger,
}: AddToPlaylistButtonProps) {
  const [open, setOpen] = useState(false)
  const inPlaylist = useIsVideoInAnyPlaylist(videoId)
  const containerRef = useRef<HTMLSpanElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const handlePointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", handlePointer)
    document.addEventListener("keydown", handleKey)
    return () => {
      document.removeEventListener("pointerdown", handlePointer)
      document.removeEventListener("keydown", handleKey)
    }
  }, [open])

  // The menu portals nowhere but React still bubbles its events to a
  // surrounding row's click handlers, so they are stopped here.
  return (
    <span
      ref={containerRef}
      className="relative inline-flex"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {renderTrigger(() => setOpen((value) => !value), { inPlaylist, open, menuId })}
      {open && (
        <AddToPlaylistMenu
          videoId={videoId}
          videoTitle={videoTitle}
          menuId={menuId}
          isInQueue={isInQueue}
          onAddToQueue={onAddToQueue}
          channelName={channelName}
          align={menuAlign}
          nextVideo={nextVideo}
          previousVideo={previousVideo}
          onRequestClose={() => setOpen(false)}
        />
      )}
    </span>
  )
}
