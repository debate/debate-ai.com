/**
 * @fileoverview Watch History and Playlists controls beside the library's
 * "Add to the library" button. They replace the My Playlists / Watch History
 * rows that used to live under the Videos sidebar node: picking a playlist
 * opens My Playlists on that selection, and Watch History is a direct link.
 *
 * Both controls are icon-only (matching the rest of the sticky toolbar) so they
 * stay on the same row as Submit and the search-bar icon buttons.
 *
 * @module components/videos/search/LibraryToolbarControls
 */

"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { History, ListVideo } from "lucide-react"
import { Button } from "../../../ui/primitives/button"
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip"
import { useVideoPlaylists } from "../../../hooks/useVideoPlaylists"
import {
  CREATE_PLAYLIST_VALUE,
  PlaylistNameDialog,
} from "../playlists/PlaylistManager"
import {
  FAVORITES_PLAYLIST_ID,
  FAVORITES_PLAYLIST_NAME,
  videoPlaylistLibraryPath,
} from "../../../state/videoPlaylists"
import { cn } from "../../../ui/lib/utils"

const FAVORITES_HREF = "/videos/favorites"
const HISTORY_HREF = "/videos/history"

/**
 * Watch History link and playlist selector for the sticky library toolbar.
 */
export function LibraryToolbarControls() {
  const pathname = usePathname()
  const router = useRouter()
  const playlists = useVideoPlaylists()
  const { selected, userPlaylists, premade, atLimit } = playlists
  const [creating, setCreating] = useState(false)
  const onHistory = pathname === HISTORY_HREF || pathname.startsWith(`${HISTORY_HREF}/`)
  const onFavoritesPage =
    pathname === FAVORITES_HREF || pathname.startsWith(`${FAVORITES_HREF}/`)

  function goToPlaylist(id: string) {
    playlists.select(id)
    const href = videoPlaylistLibraryPath(id)
    if (onFavoritesPage) router.replace(href)
    else router.push(href)
  }

  function handleValueChange(value: string) {
    if (value === CREATE_PLAYLIST_VALUE) {
      setCreating(true)
      return
    }
    goToPlaylist(value)
  }

  function createPlaylist(name: string): string | null {
    const result = playlists.create(name)
    if (!result.ok) return result.error
    goToPlaylist(result.playlist.id)
    return null
  }

  return (
    <div className="flex items-center gap-1 shrink-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            asChild
            variant={onHistory ? "secondary" : "outline"}
            size="icon"
            className={cn("shrink-0", onHistory && "pointer-events-none")}
          >
            <Link
              href={HISTORY_HREF}
              aria-label="Watch history"
              aria-current={onHistory ? "page" : undefined}
              data-testid="watch-history-toolbar"
            >
              <History className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Watch history</TooltipContent>
      </Tooltip>

      <Select value={selected.id} onValueChange={handleValueChange}>
        <Tooltip>
          <TooltipTrigger asChild>
            <SelectTrigger
              aria-label="Playlists"
              data-testid="playlists-toolbar-select"
              className={cn(
                "size-9 shrink-0 justify-center gap-0 px-0 shadow-xs",
                // Icon-only: hide the selected name and the built-in chevron.
                "[&_[data-slot=select-value]]:hidden [&>svg:last-child]:hidden",
              )}
            >
              <ListVideo className="h-4 w-4" aria-hidden />
              <SelectValue placeholder="Playlists" />
            </SelectTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Playlists</TooltipContent>
        </Tooltip>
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

      <PlaylistNameDialog
        open={creating}
        onOpenChange={setCreating}
        title="Create new playlist"
        description="Give your playlist a name. You can add videos to it from any video row or watch page."
        submitLabel="Create playlist"
        onSubmit={createPlaylist}
      />
    </div>
  )
}
