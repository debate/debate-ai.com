/**
 * @fileoverview "Add to playlist" for one video: a trigger (drawn by the
 * caller, so each surface keeps its own button look) that opens a dialog with
 * a checkbox per playlist — Favorites first, then the user's own — plus a way
 * to make a new playlist and put the video straight into it.
 *
 * Favorites is the default playlist and the only way to star a video: it is the
 * first row, marked with a star that fills while the video is in it, and its
 * checkbox writes the same favorites list the old standalone star did. Pre-made
 * playlists are not listed because they are read-only.
 *
 * @module components/playlists/AddToPlaylistButton
 */

"use client"

import { useId, useState, type FormEvent, type ReactNode } from "react"
import { Button } from "../../../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../ui/primitives/dialog"
import { Input } from "../../../ui/primitives/input"
import { Star } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import { useIsVideoInAnyPlaylist, useVideoPlaylists } from "../../../hooks/useVideoPlaylists"
import {
  FAVORITES_PLAYLIST_ID,
  FAVORITES_PLAYLIST_NAME,
  MAX_PLAYLIST_NAME_LENGTH,
  PLAYLIST_LIMIT_MESSAGE,
} from "../../../state/videoPlaylists"

/** The trigger's accessible name and tooltip, which also say whether the video is saved. */
export function addToPlaylistLabel(inPlaylist: boolean): string {
  return inPlaylist ? "Add to playlist (in a playlist)" : "Add to playlist"
}

/** Props for {@link AddToPlaylistDialog}. */
interface AddToPlaylistDialogProps {
  videoId: string
  videoTitle?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** The checkbox dialog; mounted only while open so closed rows cost nothing. */
export function AddToPlaylistDialog({ videoId, videoTitle, open, onOpenChange }: AddToPlaylistDialogProps) {
  const playlists = useVideoPlaylists()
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add to playlist</DialogTitle>
          <DialogDescription>
            {videoTitle ? `Choose the playlists for “${videoTitle}”.` : "Choose the playlists for this video."}
          </DialogDescription>
        </DialogHeader>

        <fieldset className="grid max-h-60 gap-1 overflow-y-auto">
          <legend className="sr-only">Playlists</legend>
          {choices.map((choice) => {
            const isFavorites = choice.id === FAVORITES_PLAYLIST_ID
            const hintId = `${inputId}-favorites-hint`
            return (
              <div key={choice.id} className={cn(isFavorites && "mb-1 border-b pb-1")}>
                <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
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
                  <p id={hintId} className="pl-[2.375rem] pr-2 text-xs text-muted-foreground">
                    {choice.member ? "In My Favorites. " : "Star to add to My Favorites. "}
                    Your default playlist.
                  </p>
                )}
              </div>
            )
          })}
        </fieldset>

        {playlists.atLimit ? (
          <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
            {PLAYLIST_LIMIT_MESSAGE}
          </p>
        ) : (
          <form onSubmit={createAndAdd} className="grid gap-1.5" noValidate>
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
              />
              <Button type="submit" variant="outline">
                Create and add
              </Button>
            </div>
          </form>
        )}

        {error && (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Props for {@link AddToPlaylistButton}. */
interface AddToPlaylistButtonProps {
  videoId: string
  videoTitle?: string
  /**
   * Draws the trigger; `open` opens the dialog and `inPlaylist` says whether
   * the video is already in Favorites or any other playlist, so the button can
   * show it.
   */
  renderTrigger: (open: () => void, state: { inPlaylist: boolean }) => ReactNode
}

/**
 * A caller-styled trigger plus the dialog it opens.
 *
 * @param props - See {@link AddToPlaylistButtonProps}.
 */
export function AddToPlaylistButton({ videoId, videoTitle, renderTrigger }: AddToPlaylistButtonProps) {
  const [open, setOpen] = useState(false)
  const inPlaylist = useIsVideoInAnyPlaylist(videoId)
  // The dialog portals out of the row but React still bubbles its events to
  // the row's own click handlers, so they are stopped here.
  return (
    <span
      className="contents"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {renderTrigger(() => setOpen(true), { inPlaylist })}
      {open && (
        <AddToPlaylistDialog videoId={videoId} videoTitle={videoTitle} open={open} onOpenChange={setOpen} />
      )}
    </span>
  )
}
