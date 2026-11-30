/**
 * @fileoverview Gives the rankings page's "Who debated whom" graph the video
 * library's lookup, so its pinned cards link the rounds that have a video.
 * A client component so a server page can wrap the leaderboard in it (the
 * finder is a function and cannot cross the server/client boundary).
 * @module panels/HeadToHeadVideos
 */

"use client"

import type { ReactNode } from "react"
import { HeadToHeadVideosProvider } from "@debate-ai/rankings/src/leaderboard/network/HeadToHeadVideosSlot"
import { findHeadToHeadVideos } from "../lib/head-to-head-videos"

/** Wraps a rankings leaderboard so its head-to-head graph can show round videos. */
export function HeadToHeadVideos({ children }: { children: ReactNode }) {
  return <HeadToHeadVideosProvider find={findHeadToHeadVideos}>{children}</HeadToHeadVideosProvider>
}
