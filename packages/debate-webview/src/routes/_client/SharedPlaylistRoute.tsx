"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { SharedPlaylistView, fetchSharedPlaylist, type SharedPlaylistResult } from "@debate-ai/videos"

/**
 * A shared video playlist (`/videos/playlists/<id>`) outside Next.
 *
 * The web app reads the playlist and the viewer's session from D1 on the
 * server (`app/videos/playlists/[id]/page.tsx`). A host without the Worker
 * asks `GET /api/video-playlists/<id>` for the same snapshot — with the
 * session cookie, so an owner still sees their private playlist — and renders
 * the same `SharedPlaylistView`.
 */
export default function SharedPlaylistRoute() {
  const params = useParams<{ id?: string }>()
  const id = typeof params.id === "string" ? params.id : ""
  const [result, setResult] = useState<SharedPlaylistResult | null>(null)

  useEffect(() => {
    let cancelled = false
    setResult(null)
    void fetchSharedPlaylist(id).then((next) => {
      if (!cancelled) setResult(next)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {!result ? (
        <p className="text-sm text-muted-foreground">Loading playlist…</p>
      ) : result.status === "not-found" ? (
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">Playlist not found</h1>
          <p className="text-sm text-muted-foreground">
            It may have been deleted or made private. If it is yours, sign in to see it.
          </p>
        </div>
      ) : result.status === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn’t load this playlist. Check your connection and try again.
        </p>
      ) : (
        <SharedPlaylistView playlist={result.playlist} isOwner={result.viewer.isOwner} />
      )}
    </main>
  )
}
