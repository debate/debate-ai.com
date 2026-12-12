/**
 * @fileoverview The playlist manager at the top of My Playlists: a dropdown to
 * pick the playlist being shown (Favorites, the user's own, followed channels,
 * then the pre-made "Greatest …" group), a "Create new playlist" entry that
 * asks for a name, and rename / delete for the user's own playlists (or
 * unfollow for a selected channel).
 *
 * Favorites and the pre-made playlists are read-only here: no rename, no
 * delete, and the pre-made group says so. At the 50-playlist limit the create
 * entry is disabled and a message says why.
 *
 * @module components/playlists/PlaylistManager
 */

"use client"

import { useEffect, useId, useState, type FormEvent } from "react"
import { Check, Copy, Lock, Pencil, Trash2, UserMinus } from "lucide-react"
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../../../ui/primitives/select"
import { useVideoPlaylists } from "../../../hooks/useVideoPlaylists"
import {
  CHANNEL_FOLLOW_LIMIT_MESSAGE,
  MAX_FOLLOWED_CHANNELS,
} from "../../../state/videoFollowedChannels"
import {
  FAVORITES_PLAYLIST_ID,
  FAVORITES_PLAYLIST_NAME,
  MAX_PLAYLIST_NAME_LENGTH,
  MAX_USER_PLAYLISTS,
  PLAYLIST_LIMIT_MESSAGE,
  videoPlaylistSharePath,
} from "../../../state/videoPlaylists"

/** The dropdown value of the "Create new playlist" entry; never a real id. */
export const CREATE_PLAYLIST_VALUE = "__create_playlist__"

/** Props for {@link PlaylistNameDialog}. */
interface PlaylistNameDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  submitLabel: string
  initialName?: string
  /** Returns an error message to show, or `null` once it succeeded. */
  onSubmit: (name: string) => string | null
}

/** A dialog that asks for a playlist name and shows why one was refused. */
export function PlaylistNameDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  initialName = "",
  onSubmit,
}: PlaylistNameDialogProps) {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const inputId = useId()
  const errorId = useId()

  useEffect(() => {
    if (open) {
      setName(initialName)
      setError(null)
    }
  }, [open, initialName])

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const problem = onSubmit(name)
    if (problem) {
      setError(problem)
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <label htmlFor={inputId} className="text-sm font-medium">
              Playlist name
            </label>
            <Input
              id={inputId}
              value={name}
              maxLength={MAX_PLAYLIST_NAME_LENGTH}
              autoComplete="off"
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => {
                setName(event.target.value)
                if (error) setError(null)
              }}
            />
            {error && (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Props for {@link PlaylistManager}. */
interface PlaylistManagerProps {
  /** How many videos the shown playlist has, when the page knows. */
  videoCount?: number
  className?: string
}

/**
 * The playlist dropdown and its create / rename / delete controls.
 *
 * @param props - See {@link PlaylistManagerProps}.
 */
export function PlaylistManager({ videoCount, className }: PlaylistManagerProps) {
  const playlists = useVideoPlaylists()
  const { selected, userPlaylists, followedChannels, premade, atLimit, atChannelLimit } = playlists
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [unfollowing, setUnfollowing] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const labelId = useId()
  const limitId = useId()
  const channelLimitId = useId()
  const shareErrorId = useId()

  const selectedUser = selected.kind === "user" ? selected.playlist : null
  const selectedChannel = selected.kind === "channel" ? selected.channel : null
  const isPublic = selectedUser?.isPublic === true
  const sharePath = selectedUser ? videoPlaylistSharePath(selectedUser.id) : null

  useEffect(() => {
    setShareError(null)
    setCopied(false)
  }, [selected.id])

  function handleValueChange(value: string) {
    if (value === CREATE_PLAYLIST_VALUE) {
      setCreating(true)
      return
    }
    playlists.select(value)
  }

  function createPlaylist(name: string): string | null {
    const result = playlists.create(name)
    if (!result.ok) return result.error
    playlists.select(result.playlist.id)
    return null
  }

  function renamePlaylist(name: string): string | null {
    if (selected.kind !== "user") return "That playlist can't be renamed."
    const result = playlists.rename(selected.id, name)
    return result.ok ? null : result.error
  }

  async function togglePublic(next: boolean) {
    if (!selectedUser) return
    setShareBusy(true)
    setShareError(null)
    const result = await playlists.setPublic(selectedUser.id, next)
    setShareBusy(false)
    if (!result.ok) {
      setShareError(result.error)
      return
    }
    setShareError(null)
  }

  async function copyShareLink() {
    if (!sharePath || typeof window === "undefined") return
    const url = `${window.location.origin}${sharePath}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setShareError("Couldn’t copy the link. Copy it from the address bar after opening the playlist.")
    }
  }

  return (
    <section aria-labelledby={labelId} className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <span id={labelId} className="sr-only">
          Playlist manager
        </span>
        <div className="w-full sm:w-72">
          <Select value={selected.id} onValueChange={handleValueChange}>
            <SelectTrigger className="h-9" aria-label="Select playlist" data-testid="playlist-select">
              <SelectValue placeholder="Select a playlist" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>My playlists</SelectLabel>
                <SelectItem value={FAVORITES_PLAYLIST_ID}>{FAVORITES_PLAYLIST_NAME}</SelectItem>
                {userPlaylists.map((playlist) => (
                  <SelectItem key={playlist.id} value={playlist.id}>
                    {playlist.name}
                    {playlist.isPublic ? " (public)" : ""}
                  </SelectItem>
                ))}
              </SelectGroup>
              {followedChannels.length > 0 && (
                <>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectLabel>Followed channels</SelectLabel>
                    {followedChannels.map((channel) => (
                      <SelectItem key={channel.id} value={channel.id}>
                        {channel.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </>
              )}
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel>Pre-made playlists</SelectLabel>
                {premade.map((playlist) => (
                  <SelectItem key={playlist.id} value={playlist.id}>
                    {playlist.name}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectSeparator />
              <SelectItem value={CREATE_PLAYLIST_VALUE} disabled={atLimit}>
                + Create new playlist
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {selected.kind === "user" && (
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" size="icon" aria-label="Rename playlist" onClick={() => setRenaming(true)}>
              <Pencil />
            </Button>
            <Button type="button" variant="outline" size="icon" aria-label="Delete playlist" onClick={() => setDeleting(true)}>
              <Trash2 />
            </Button>
          </div>
        )}

        {selectedChannel && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Unfollow channel"
              data-testid="unfollow-channel"
              onClick={() => setUnfollowing(true)}
            >
              <UserMinus />
            </Button>
          </div>
        )}

        <p className="text-sm text-muted-foreground" data-testid="playlist-summary">
          {selected.kind === "favorites" && "Default playlist"}
          {selected.kind === "premade" && (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3.5 w-3.5" aria-hidden />
              Pre-made, read-only: {selected.premade.description}
            </span>
          )}
          {selected.kind === "user" && `${userPlaylists.length} of ${MAX_USER_PLAYLISTS} playlists`}
          {selected.kind === "channel" &&
            `${followedChannels.length} of ${MAX_FOLLOWED_CHANNELS} followed channels`}
          {typeof videoCount === "number" && ` · ${videoCount} ${videoCount === 1 ? "video" : "videos"}`}
        </p>
      </div>

      {selectedUser && (
        <div className="mt-3 space-y-2" data-testid="playlist-share">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={isPublic}
              disabled={shareBusy}
              aria-describedby={shareError ? shareErrorId : undefined}
              data-testid="playlist-public-toggle"
              onChange={(event) => void togglePublic(event.target.checked)}
            />
            <span>
              <span className="font-medium">Make this playlist public.</span> Anyone with the link can view it
              (read-only). The name is checked automatically before it goes live; private is the default.
            </span>
          </label>
          {shareBusy && (
            <p role="status" className="text-sm text-muted-foreground">
              {isPublic ? "Updating…" : "Checking the playlist name…"}
            </p>
          )}
          {shareError && (
            <p id={shareErrorId} role="alert" className="text-sm text-destructive" data-testid="playlist-share-error">
              {shareError}
            </p>
          )}
          {isPublic && sharePath && (
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full truncate rounded border bg-muted/40 px-2 py-1 text-xs" data-testid="playlist-share-url">
                {sharePath}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={() => void copyShareLink()} data-testid="playlist-copy-link">
                {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                {copied ? "Copied" : "Copy link"}
              </Button>
            </div>
          )}
        </div>
      )}

      {atLimit && (
        <p id={limitId} role="status" className="mt-2 text-sm text-amber-700 dark:text-amber-400">
          {PLAYLIST_LIMIT_MESSAGE}
        </p>
      )}

      {atChannelLimit && (
        <p id={channelLimitId} role="status" className="mt-2 text-sm text-amber-700 dark:text-amber-400">
          {CHANNEL_FOLLOW_LIMIT_MESSAGE}
        </p>
      )}

      <PlaylistNameDialog
        open={creating}
        onOpenChange={setCreating}
        title="Create new playlist"
        description="Give your playlist a name. You can add videos to it from any video row or watch page. Follow channels from a video card’s bell or the watch page’s add-to-playlist menu to list them here too."
        submitLabel="Create playlist"
        onSubmit={createPlaylist}
      />

      {selected.kind === "user" && (
        <>
          <PlaylistNameDialog
            open={renaming}
            onOpenChange={setRenaming}
            title="Rename playlist"
            description="Choose a new name for this playlist. If it’s public, the new name is checked before it stays public."
            submitLabel="Save name"
            initialName={selected.name}
            onSubmit={renamePlaylist}
          />
          <Dialog open={deleting} onOpenChange={setDeleting}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Delete “{selected.name}”?</DialogTitle>
                <DialogDescription>
                  The playlist is removed. The videos stay in the library and in your other playlists.
                  {isPublic ? " Its public link will stop working." : ""}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    playlists.remove(selected.id)
                    setDeleting(false)
                  }}
                >
                  Delete playlist
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {selectedChannel && (
        <Dialog open={unfollowing} onOpenChange={setUnfollowing}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Unfollow “{selectedChannel.name}”?</DialogTitle>
              <DialogDescription>
                This channel leaves your Followed channels list. Its videos stay in the library.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUnfollowing(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                data-testid="confirm-unfollow-channel"
                onClick={() => {
                  playlists.unfollowChannel(selectedChannel.id)
                  playlists.select(FAVORITES_PLAYLIST_ID)
                  setUnfollowing(false)
                }}
              >
                Unfollow channel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
