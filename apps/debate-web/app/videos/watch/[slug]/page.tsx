import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { videoPageTitle, videoRouteHref, type VideoType } from "@debate-ai/videos"
import { getVideoBySlug } from "@/lib/videos/video-repository"

/**
 * The watch page's old address, `/videos/watch/<title-slug>` or
 * `/videos/watch/<title-slug>-<videoId>`, kept as a redirect to the canonical one.
 *
 * Every one of these links is somewhere out in the world — in a coach's
 * shared doc, in a Discord message, in a search index — and the slug
 * still resolves the video, so none of them has to break. What they get now
 * is a permanent redirect to the canonical address —
 * `/videos/<season>/<tournament>/<round>/<teams>` for a round,
 * `/videos/<season>/<event>/<matchup>` otherwise — which is where the page
 * itself lives; see `app/videos/_watch/video-route-page.tsx`.
 *
 * A slug naming a video the library no longer holds still 404s here. The
 * one query parameter carried across is `redo`, a drill's id (see
 * `packages/videos/debate-videos/src/components/videos/watch/WatchRebuttalRedo.tsx`).
 */

interface PageProps {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ redo?: string | string[] }>
}

/** Resolves the video this slug names, or `null`. */
async function videoForSlug(slug: string): Promise<VideoType | null> {
  return (await getVideoBySlug(slug)) as VideoType | null
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const video = await videoForSlug(slug)

  // The page redirects, so this metadata is only ever read by a crawler that
  // does not follow it. Point it at the canonical address either way.
  if (!video) return { title: "Video not found", robots: { index: false, follow: false } }
  return {
    title: videoPageTitle(video),
    alternates: { canonical: videoRouteHref(video) },
  }
}

export default async function LegacyWatchVideoPage({ params, searchParams }: PageProps) {
  const { slug } = await params
  const video = await videoForSlug(slug)
  if (!video) notFound()

  // A "Your drills" card links here with `?redo=<drillId>`; the redo panel
  // on the canonical page reads it, so it has to survive the redirect.
  const redo = (await searchParams)?.redo
  const drillId = Array.isArray(redo) ? redo[0] : redo
  const href = videoRouteHref(video)
  permanentRedirect(drillId ? `${href}${href.includes("?") ? "&" : "?"}redo=${encodeURIComponent(drillId)}` : href)
}
