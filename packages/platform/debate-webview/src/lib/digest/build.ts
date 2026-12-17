/**
 * @fileoverview Builds the content of one monthly digest from candidate
 * items. Pure: the database queries are in `collect.ts`, the email in
 * `@debate-ai/emails`' `DigestEmail`.
 *
 * Only items created in `(since, now]` count. Tip rounds and top files are
 * bucketed into the four product formats (Policy, College Policy, LD, PF);
 * each format shows up to five tip rounds (top picks first, then by views)
 * and the two newest files. A format with nothing in either section is left
 * out. When every format is empty `buildDigest` returns `null`, which the
 * sender treats as "nothing new, skip the send".
 */

import type { DigestEmailItem } from "@debate-ai/emails";
import { DIGEST_FORMATS, type DigestFormatId } from "./formats";
import {
  DEFAULT_DIGEST_CAPS,
  type DigestCaps,
  type DigestContent,
  type DigestFileCandidate,
  type DigestFormatContent,
  type DigestVideoCandidate,
} from "./types";

/** About a month between scheduled sends (cron is the 1st; slack covers jitter). */
export const DIGEST_INTERVAL_DAYS = 30;
export const DAY_MS = 86_400_000;

export interface BuildDigestInput {
  files: readonly DigestFileCandidate[];
  videos: readonly DigestVideoCandidate[];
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

/** Newest / highest first, one entry per key, only those created in `(sinceMs, untilMs]`. */
function pickWindowed<T>(
  items: readonly T[],
  {
    key,
    time,
    sinceMs,
    untilMs,
    compare,
    cap,
  }: {
    key: (item: T) => string;
    time: (item: T) => number;
    sinceMs: number;
    untilMs: number;
    compare: (a: T, b: T) => number;
    cap: number;
  },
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
    .sort(compare);
  return { picked: fresh.slice(0, Math.max(0, cap)), total: fresh.length };
}

const toItem = ({ title, path, detail }: { title: string; path: string; detail?: string }): DigestEmailItem => ({
  title,
  href: path,
  ...(detail ? { detail } : {}),
});

function formatIdOfFile(file: DigestFileCandidate): DigestFormatId | null {
  return file.formatId ?? null;
}

function formatIdOfRound(video: DigestVideoCandidate): DigestFormatId | null {
  return video.formatId ?? null;
}

/** Tip rounds: curated top picks first, then by views, then newest. */
function compareRounds(a: DigestVideoCandidate, b: DigestVideoCandidate): number {
  const pick = Number(Boolean(b.isTopPick)) - Number(Boolean(a.isTopPick));
  if (pick !== 0) return pick;
  const views = (b.viewCount ?? 0) - (a.viewCount ?? 0);
  if (views !== 0) return views;
  return b.publishedMs - a.publishedMs || a.videoId.localeCompare(b.videoId);
}

/** The digest for the window since the last send, or `null` when nothing is new. */
export function buildDigest(input: BuildDigestInput): DigestContent | null {
  const caps = { ...DEFAULT_DIGEST_CAPS, ...input.caps };
  const sinceMs = digestSince(input.lastSentAtMs, input.nowMs);
  const untilMs = input.nowMs;
  const window = { sinceMs, untilMs };

  const roundVideos = input.videos.filter((video) => video.isRound && formatIdOfRound(video));

  const formats: DigestFormatContent[] = [];
  let totalFiles = 0;
  let totalRounds = 0;

  for (const format of DIGEST_FORMATS) {
    const formatFiles = input.files.filter((file) => formatIdOfFile(file) === format.id);
    const formatRounds = roundVideos.filter((video) => formatIdOfRound(video) === format.id);

    const files = pickWindowed(formatFiles, {
      ...window,
      key: (f) => String(f.id),
      time: (f) => f.createdAtMs,
      compare: (a, b) => b.createdAtMs - a.createdAtMs || a.id - b.id,
      cap: caps.filesPerFormat,
    });
    const rounds = pickWindowed(formatRounds, {
      ...window,
      key: (v) => v.videoId,
      time: (v) => v.publishedMs,
      compare: compareRounds,
      cap: caps.roundsPerFormat,
    });

    totalFiles += files.total;
    totalRounds += rounds.total;

    if (files.picked.length === 0 && rounds.picked.length === 0) continue;

    formats.push({
      id: format.id,
      label: format.label,
      files: files.picked.map(toItem),
      rounds: rounds.picked.map(toItem),
      totals: { files: files.total, rounds: rounds.total },
    });
  }

  if (formats.length === 0) return null;

  return {
    periodLabel: digestPeriodLabel(sinceMs, untilMs),
    formats,
    totals: { files: totalFiles, rounds: totalRounds },
    sinceMs,
    untilMs,
  };
}
