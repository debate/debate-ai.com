/**
 * @fileoverview Round videos for the rankings page's "Who debated whom" graph:
 * given one team and its opponents, the rounds the team debated each of them.
 * Handed to `HeadToHeadVideosProvider` from `@debate-ai/rankings/leaderboard`,
 * which cannot query the library itself (this package depends on it).
 *
 * One query per team: its rounds in the format (from the browser's copy of
 * the library when there is one, else `/api/videos`), then each opponent is
 * matched against the other side with the same whole-word rule the
 * competitor filter uses (`competitorMatches`). Per-speech uploads of one
 * debate fold into its first video.
 * @module lib/head-to-head-videos
 */

import type { HeadToHeadVideo, HeadToHeadVideoQuery } from "@debate-ai/rankings/leaderboard"
import { MAX_VIDEO_PAGE_SIZE, competitorMatches, competitorPhrases } from "../data/video-query"
import { buildVideoParams, toVideoQueryParams, type VideoFeedFilters } from "../hooks/useVideoFeed"
import { queryVideoIndex } from "../state/videoIndexCache"
import { stackKeyOf } from "../components/videos/grid/video-stacks"
import type { DebateStyle, VideoFeedResponse, VideoType } from "../types/videos"
import { videoRouteHref } from "./video-route"

/** A team's rounds in one format, newest first: the local index, else one API page. */
async function teamRounds(team: string[], style: DebateStyle): Promise<VideoType[]> {
  const filters: VideoFeedFilters = { source: "round", competitors: team, styles: [style], sort: "Recency" }
  const local = queryVideoIndex(toVideoQueryParams(filters, 0, MAX_VIDEO_PAGE_SIZE))
  if (local) return local.videos
  // Plain fetch, not grab: grab cancels an in-flight request to the same path,
  // which would abort the page's own video feed.
  const query = new URLSearchParams(buildVideoParams(filters, 0, MAX_VIDEO_PAGE_SIZE))
  const response = await fetch(`/api/videos?${query}`)
  if (!response.ok) throw new Error(`videos ${response.status}`)
  const data = (await response.json()) as VideoFeedResponse
  return data.videos ?? []
}

/** The graph's view of a video. */
function toHeadToHeadVideo(video: VideoType): HeadToHeadVideo {
  return {
    id: video[0],
    title: video[1],
    href: videoRouteHref(video),
    tournament: video[7] ?? null,
    round: video[8] ?? null,
    year: video[17] ?? null,
  }
}

/**
 * Keeps the videos naming `opponent` on either side (or, with no teams
 * recorded, in the title), one per debate.
 *
 * @param videos - The team's rounds, newest first.
 * @param opponent - The opponent's phrases (`teamSearchNames`).
 */
export function opponentVideos(videos: readonly VideoType[], opponent: readonly string[]): HeadToHeadVideo[] {
  const phrases = competitorPhrases(opponent)
  if (!phrases.length) return []
  const stacks = new Set<string>()
  const out: HeadToHeadVideo[] = []
  for (const video of videos) {
    if (!competitorMatches({ affTeam: video[9] ?? null, negTeam: video[10] ?? null, title: video[1] }, phrases)) continue
    const stack = stackKeyOf(video)
    if (stack) {
      if (stacks.has(stack)) continue
      stacks.add(stack)
    }
    out.push(toHeadToHeadVideo(video))
  }
  return out
}

/** The `HeadToHeadVideoFinder` the rankings page is given. */
export async function findHeadToHeadVideos(query: HeadToHeadVideoQuery): Promise<HeadToHeadVideo[][]> {
  const videos = await teamRounds(query.team, query.style)
  return query.opponents.map((opponent) => opponentVideos(videos, opponent))
}
