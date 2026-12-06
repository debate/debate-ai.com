import type { DigestEmailItem } from "@debate-ai/emails";

/** A Topic Starter file created since the last digest. */
export interface DigestFileCandidate {
  id: number;
  title: string;
  /** Site path, `/<topicCode>/<folders>/<file>`. */
  path: string;
  createdAtMs: number;
  /** One line under the title, e.g. "Policy · 42 cards". */
  detail?: string;
}

/** An available video published since the last digest. */
export interface DigestVideoCandidate {
  videoId: string;
  title: string;
  /** Site path of the video's watch page. */
  path: string;
  publishedMs: number;
  detail?: string;
  /**
   * Round shelf membership: a non-null debate `style` (Policy, PF, LD, …).
   * Lectures stay under New videos; rounds under New rounds.
   */
  isRound: boolean;
}

/** A practice drill that can be started from a video. */
export interface DigestDrillCandidate {
  /** Unique per drill: `<playlistId>:<videoId>`. */
  key: string;
  title: string;
  path: string;
  /** The video's publish time, which orders drills like their videos. */
  sortMs: number;
  detail?: string;
}

export interface DigestCaps {
  files: number;
  videos: number;
  rounds: number;
  drills: number;
}

export const DEFAULT_DIGEST_CAPS: DigestCaps = { files: 8, videos: 8, rounds: 8, drills: 5 };

export interface DigestContent {
  periodLabel: string;
  files: DigestEmailItem[];
  /** Lecture / non-round videos. */
  videos: DigestEmailItem[];
  /** Debate round videos. */
  rounds: DigestEmailItem[];
  drills: DigestEmailItem[];
  /** How many items each section had before it was capped. */
  totals: { files: number; videos: number; rounds: number; drills: number };
  /** Window the digest covers, in epoch ms. */
  sinceMs: number;
  untilMs: number;
}
