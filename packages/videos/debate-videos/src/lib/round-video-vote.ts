/**
 * @fileoverview Community ballots on a round or redo video: Aff or Neg, plus
 * the voter's written reason. Shared by the watch panel and
 * `/api/videos/votes` so both reject the same bodies.
 *
 * The GET answer never includes another viewer's reason or identity — only
 * the tally, and the signed-in viewer's own ballot.
 *
 * @module lib/round-video-vote
 */

import { resolveDemoStyle } from "../data/demo-style"
import { isRedoVideo } from "./redo-video"

/** Where the watch page reads and writes a ballot. */
export const ROUND_VIDEO_VOTE_PATH = "/api/videos/votes"

/** Longest reason a ballot may carry. */
export const MAX_VOTE_REASON_LENGTH = 500

export type RoundVoteSide = "aff" | "neg"

/** The signed-in viewer's own ballot, returned only to that viewer. */
export interface OwnRoundVote {
  side: RoundVoteSide
  reason: string
}

/** What `GET` and `PUT /api/videos/votes` answer with. */
export interface RoundVideoVoteState {
  aff: number
  neg: number
  signedIn: boolean
  myVote: OwnRoundVote | null
}

/** Fields the vote route reads to decide whether a video may be voted on. */
export interface VoteEligibleVideo {
  title: string
  style?: number | null
  category?: string | null
  demoStyle?: number | null
}

/**
 * True for a recorded round, a demo debate the watch page treats as a round,
 * or a redo video. Lectures stay out.
 */
export function canVoteOnVideo(video: VoteEligibleVideo): boolean {
  if (typeof video.style === "number") return true
  if (resolveDemoStyle({ style: video.style, category: video.category, title: video.title, demoStyle: video.demoStyle })) {
    return true
  }
  return isRedoVideo(video.title)
}

/** True when `value` is a side a ballot may name. */
export function isRoundVoteSide(value: unknown): value is RoundVoteSide {
  return value === "aff" || value === "neg"
}

export type ParsedRoundVote =
  | { ok: true; videoId: string; side: RoundVoteSide; reason: string }
  | { ok: false; error: string }

/**
 * Reads a PUT body. The reason is required: a ballot without one is not a
 * vote this panel accepts.
 */
export function parseRoundVoteBody(body: unknown): ParsedRoundVote {
  if (!body || typeof body !== "object") return { ok: false, error: "Send a vote and a reason." }
  const raw = body as Record<string, unknown>
  const videoId = typeof raw.id === "string" ? raw.id.trim().slice(0, 64) : ""
  if (!videoId) return { ok: false, error: "Name the video." }
  if (!isRoundVoteSide(raw.side)) return { ok: false, error: "Vote Aff or Neg." }
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : ""
  if (!reason) return { ok: false, error: "Write a reason for your vote." }
  if (reason.length > MAX_VOTE_REASON_LENGTH) {
    return { ok: false, error: `Keep the reason under ${MAX_VOTE_REASON_LENGTH} characters.` }
  }
  return { ok: true, videoId, side: raw.side, reason }
}

/** A GET/PUT payload, with missing fields filled so the panel can render. */
export function parseRoundVideoVoteState(value: unknown): RoundVideoVoteState {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {}
  const my = raw.myVote && typeof raw.myVote === "object" ? (raw.myVote as Record<string, unknown>) : null
  const myVote =
    my && isRoundVoteSide(my.side) && typeof my.reason === "string"
      ? { side: my.side, reason: my.reason }
      : null
  return {
    aff: typeof raw.aff === "number" && raw.aff >= 0 ? raw.aff : 0,
    neg: typeof raw.neg === "number" && raw.neg >= 0 ? raw.neg : 0,
    signedIn: raw.signedIn === true,
    myVote,
  }
}
