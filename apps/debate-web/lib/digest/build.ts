/**
 * @fileoverview Builds the content of one weekly digest from candidate
 * items. Pure: the database queries are in `collect.ts`, the email in
 * `@debate-ai/emails`' `DigestEmail`.
 *
 * Only items created in `(since, now]` count; each section is ordered newest
 * first, then capped, and a section with nothing in it is left empty (the
 * template drops it). Videos are split into lecture videos and round videos
 * (by `isRound`). When every content section is empty `buildDigest` returns
 * `null`, which the sender treats as "nothing new, skip the send".
 */

import type { DigestEmailItem } from "@debate-ai/emails";
import { DEFAULT_DIGEST_CAPS, type DigestCaps, type DigestContent, type DigestDrillCandidate, type DigestFileCandidate, type DigestVideoCandidate } from "./types";

export const DIGEST_INTERVAL_DAYS = 7;
export const DAY_MS = 86_400_000;

export interface BuildDigestInput {
  files: readonly DigestFileCandidate[];
  videos: readonly DigestVideoCandidate[];
  drills: readonly DigestDrillCandidate[];
  /** When the last digest went out; null before the first. Items at or before it are not new. */
  lastSentAtMs: number | null;
  nowMs: number;
  caps?: Partial<DigestCaps>;
}

/** The start of the window a digest covers. */
export function digestSince(lastSentAtMs: number | null, nowMs: number): number {
  return lastSentAtMs ?? nowMs - DIGEST_INTERVAL_DAYS * DAY_MS;
}

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function digestPeriodLabel(sinceMs: number, untilMs: number): string {
  return `${dateFormat.format(sinceMs)} – ${dateFormat.format(untilMs)}`;
}

/** Newest first, one entry per key, only those created in `(sinceMs, untilMs]`. */
function pickNew<T>(
  items: readonly T[],
  { key, time, sinceMs, untilMs, cap }: { key: (item: T) => string; time: (item: T) => number; sinceMs: number; untilMs: number; cap: number },
): { picked: T[]; total: number } {
  const seen = new Set<string>();
  const fresh = items
    .filter((item) => {
      const at = time(item);
      return Number.isFinite(at) && at > sinceMs && at <= untilMs;
    })
    .filter((item) => {
      const id = key(item);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((a, b) => time(b) - time(a) || key(a).localeCompare(key(b)));
  return { picked: fresh.slice(0, Math.max(0, cap)), total: fresh.length };
}

const toItem = ({ title, path, detail }: { title: string; path: string; detail?: string }): DigestEmailItem => ({
  title,
  href: path,
  ...(detail ? { detail } : {}),
});

/** The digest for the window since the last send, or `null` when nothing is new. */
export function buildDigest(input: BuildDigestInput): DigestContent | null {
  const caps = { ...DEFAULT_DIGEST_CAPS, ...input.caps };
  const sinceMs = digestSince(input.lastSentAtMs, input.nowMs);
  const untilMs = input.nowMs;
  const window = { sinceMs, untilMs };

  const lectureVideos = input.videos.filter((video) => !video.isRound);
  const roundVideos = input.videos.filter((video) => video.isRound);

  const files = pickNew(input.files, { ...window, key: (f) => String(f.id), time: (f) => f.createdAtMs, cap: caps.files });
  const videos = pickNew(lectureVideos, { ...window, key: (v) => v.videoId, time: (v) => v.publishedMs, cap: caps.videos });
  const rounds = pickNew(roundVideos, { ...window, key: (v) => v.videoId, time: (v) => v.publishedMs, cap: caps.rounds });
  const drills = pickNew(input.drills, { ...window, key: (d) => d.key, time: (d) => d.sortMs, cap: caps.drills });

  if (files.total + videos.total + rounds.total + drills.total === 0) return null;
  return {
    periodLabel: digestPeriodLabel(sinceMs, untilMs),
    files: files.picked.map(toItem),
    videos: videos.picked.map(toItem),
    rounds: rounds.picked.map(toItem),
    drills: drills.picked.map(toItem),
    totals: { files: files.total, videos: videos.total, rounds: rounds.total, drills: drills.total },
    sinceMs,
    untilMs,
  };
}
