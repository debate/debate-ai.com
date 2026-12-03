"use client"

/**
 * @fileoverview Read-only list of videos on a shared playlist page. Loads
 * titles from `/api/videos?ids=…` and links each row to the watch page.
 */

import { useEffect, useState } from "react"
import Link from "next/link"

interface SharedVideo {
  id: string
  title: string
}

interface SharedPlaylistVideosProps {
  videoIds: string[]
}

const PAGE = 100

export function SharedPlaylistVideos({ videoIds }: SharedPlaylistVideosProps) {
  const [videos, setVideos] = useState<SharedVideo[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (videoIds.length === 0) {
      setVideos([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const byId = new Map<string, SharedVideo>()
        for (let offset = 0; offset < videoIds.length; offset += PAGE) {
          const chunk = videoIds.slice(offset, offset + PAGE)
          const response = await fetch(
            `/api/videos?ids=${encodeURIComponent(chunk.join(","))}&limit=${chunk.length}&offset=0`,
          )
          if (!response.ok) throw new Error("Failed to load videos")
          const body = (await response.json()) as { videos?: Array<{ id?: string; title?: string }> }
          for (const row of body.videos ?? []) {
            if (typeof row.id === "string" && row.id) {
              byId.set(row.id, {
                id: row.id,
                title: typeof row.title === "string" && row.title.trim() ? row.title : row.id,
              })
            }
          }
        }
        if (cancelled) return
        // Keep playlist order; drop ids the library no longer has.
        setVideos(videoIds.map((id) => byId.get(id)).filter((v): v is SharedVideo => !!v))
      } catch {
        if (!cancelled) setError("Couldn’t load the videos in this playlist.")
      }
    })()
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
