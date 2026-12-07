"use client"

/**
 * @fileoverview The shared playlist page (`/videos/playlists/<id>`): the
 * private notice, the header and the read-only list of videos. The web app
 * renders it from its server lookup; hosts without the Worker render it from
 * `fetchSharedPlaylist` (see `@debate-ai/webview`'s `SharedPlaylistRoute`).
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { fetchSharedPlaylistVideos, type SharedPlaylist, type SharedPlaylistVideo } from "../../../state/sharedPlaylist"
import { videoPlaylistLibraryPath } from "../../../state/videoPlaylists"

export interface SharedPlaylistViewProps {
  playlist: Pick<SharedPlaylist, "id" | "name" | "videoIds" | "isPublic" | "ownerName">
  /** The signed-in viewer owns it: shows the private hint and Open in My Playlists. */
  isOwner: boolean
}

/** The whole shared playlist page body (inside the host's `<main>`). */
export function SharedPlaylistView({ playlist, isOwner }: SharedPlaylistViewProps) {
  return (
    <>
      {!playlist.isPublic ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          This playlist is private. Only you can see it.
          {isOwner ? " Turn on “Make this playlist public” on My Playlists to share the link." : ""}
        </p>
      ) : null}

      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">
          <Link href="/videos/favorites" className="underline-offset-2 hover:underline">
            My Playlists
          </Link>
          {" · "}
          Shared playlist
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{playlist.name}</h1>
        <p className="text-sm text-muted-foreground">
          {playlist.videoIds.length} {playlist.videoIds.length === 1 ? "video" : "videos"}
          {playlist.ownerName ? ` · by ${playlist.ownerName}` : ""}
          {isOwner ? " · you own this playlist" : ""}
        </p>
        {isOwner ? (
          <p className="text-sm">
            <Link
              href={videoPlaylistLibraryPath(playlist.id)}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Open in My Playlists
            </Link>
            <span className="text-muted-foreground"> to rename it, change its videos or its sharing.</span>
          </p>
        ) : null}
      </header>

      <section className="mt-8" aria-labelledby="shared-playlist-videos">
        <h2 id="shared-playlist-videos" className="sr-only">
          Videos in this playlist
        </h2>
        <SharedPlaylistVideos videoIds={playlist.videoIds} />
      </section>
    </>
  )
}

/** Read-only list of a playlist's videos, each linking to its watch page. */
export function SharedPlaylistVideos({ videoIds }: { videoIds: string[] }) {
  const [videos, setVideos] = useState<SharedPlaylistVideo[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (videoIds.length === 0) {
      setVideos([])
      return
    }
    let cancelled = false
    setVideos(null)
    setError(null)
    fetchSharedPlaylistVideos(videoIds).then(
      (loaded) => {
        if (!cancelled) setVideos(loaded)
      },
      () => {
        if (!cancelled) setError("Couldn’t load the videos in this playlist.")
      },
    )
    return () => {
      cancelled = true
    }
  }, [videoIds])

  if (videoIds.length === 0) {
    return <p className="text-sm text-muted-foreground">This playlist has no videos yet.</p>
  }
  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    )
  }
  if (!videos) {
    return <p className="text-sm text-muted-foreground">Loading videos…</p>
  }
  if (videos.length === 0) {
    return <p className="text-sm text-muted-foreground">None of the videos in this playlist are available.</p>
  }

  return (
    <ol className="divide-y rounded-lg border">
      {videos.map((video, index) => (
        <li key={video.id}>
          <Link
            href={`/videos/watch/${encodeURIComponent(video.id)}`}
            className="flex items-start gap-3 px-3 py-3 text-sm hover:bg-muted/40"
          >
            <span className="w-8 shrink-0 tabular-nums text-muted-foreground">{index + 1}</span>
            <span className="font-medium leading-snug">{video.title}</span>
          </Link>
        </li>
      ))}
    </ol>
  )
}
