/**
 * @fileoverview Round videos for the "Who debated whom" graph. The video
 * library lives in `@debate-ai/videos`, which depends on this package, so the
 * graph cannot query it; the host hands a finder in through
 * {@link HeadToHeadVideosProvider} (as profiles get their Videos section from
 * `ProfileVideosProvider`), and a graph rendered without one simply shows no
 * videos.
 * @module @debate-ai/rankings/leaderboard/network/HeadToHeadVideosSlot
 */

"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { teamSearchNames } from "../../team-lookup"
import type { VideoDebateStyle } from "../../topics/debate-topics"
import type { RankingEntry } from "../../types"

/** One round video of two teams debating each other. */
export interface HeadToHeadVideo {
  /** YouTube id. */
  id: string
  title: string
  /** The video's page on the site. */
  href: string
  tournament?: string | null
  round?: string | null
  /** Season year the round was debated in. */
  year?: number | null
}

/** What the graph asks the host for: one team's rounds against each of its opponents. */
export interface HeadToHeadVideoQuery {
  /** Phrases a video names the team by (see `teamSearchNames`). */
  team: string[]
  /** The same for each opponent; the answer has one list per opponent, in this order. */
  opponents: string[][]
  /** Video library style of the format (1 Policy, 2 PF, 3 LD, 4 College). */
  style: VideoDebateStyle
}

/** The host's lookup: per opponent, the videos of the team debating it, newest first. */
export type HeadToHeadVideoFinder = (query: HeadToHeadVideoQuery) => Promise<HeadToHeadVideo[][]>

const HeadToHeadVideosContext = createContext<HeadToHeadVideoFinder | null>(null)

/** Supplies the video lookup the "Who debated whom" graph uses. */
export function HeadToHeadVideosProvider({ find, children }: { find: HeadToHeadVideoFinder; children: ReactNode }) {
  return <HeadToHeadVideosContext.Provider value={find}>{children}</HeadToHeadVideosContext.Provider>
}

const cache = new Map<string, Promise<HeadToHeadVideo[][]>>()

/**
 * Videos of `team` against each of `opponents` (one list per opponent), or
 * `null` while loading, without a provider or style, or when the lookup fails.
 * Answers are cached per pairing set, so reopening a card costs nothing.
 */
export function useHeadToHeadVideos(
  team: Pick<RankingEntry, "school" | "name"> | null,
  opponents: readonly Pick<RankingEntry, "school" | "name">[],
  style: VideoDebateStyle | null | undefined,
): HeadToHeadVideo[][] | null {
  const find = useContext(HeadToHeadVideosContext)
  const query: HeadToHeadVideoQuery | null =
    find && team && style && opponents.length
      ? { team: teamSearchNames(team), opponents: opponents.map((o) => teamSearchNames(o)), style }
      : null
  const key = query ? JSON.stringify(query) : ""
  const [state, setState] = useState<{ key: string; videos: HeadToHeadVideo[][] } | null>(null)

  useEffect(() => {
    if (!find || !query) return
    let live = true
    let promise = cache.get(key)
    if (!promise) {
      promise = find(query)
      promise.catch(() => cache.delete(key))
      cache.set(key, promise)
    }
    promise.then(
      (videos) => {
        if (live) setState({ key, videos })
      },
      () => {},
    )
    return () => {
      live = false
    }
    // `key` is the query's identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find, key])

  return state && state.key === key ? state.videos : null
}
