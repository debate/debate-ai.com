import type { DigestEmailItem } from "@debate-ai/emails";
import type { DigestFormatId } from "./formats";

/** A Topic Starter file created since the last digest. */
export interface DigestFileCandidate {
  id: number;
  title: string;
  /** Site path, `/<topicCode>/<folders>/<file>`. */
  path: string;
  createdAtMs: number;
  /** One line under the title, e.g. "Policy · 42 cards". */
  detail?: string;
  /** Which of the four digest formats this file belongs to, when known. */
  formatId?: DigestFormatId | null;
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
   * Lectures stay out of the tip-rounds sections.
   */
  isRound: boolean;
  /** Numeric debate style; used to bucket tip rounds into the four formats. */
  style?: number | null;
  /** YouTube view count — tip rounds are ordered by this within a format. */
  viewCount?: number;
  /** Curated GOAT / top-pick flag — tip rounds prefer these first. */
  isTopPick?: boolean;
  /** Which of the four digest formats this round belongs to, when known. */
  formatId?: DigestFormatId | null;
}

/**
 * @deprecated Kept so `drills.ts` keeps compiling while drills are out of the
 * monthly digest payload. Remove when that helper is deleted or remapped.
 */
export interface DigestDrillCandidate {
  key: string;
  title: string;
  path: string;
  sortMs: number;
  detail?: string;
}

/** How many tip rounds and top files each format section may show. */
export interface DigestCaps {
  roundsPerFormat: number;
  filesPerFormat: number;
}

export const DEFAULT_DIGEST_CAPS: DigestCaps = { roundsPerFormat: 5, filesPerFormat: 2 };

/** One format's tip rounds and top files in the digest. */
export interface DigestFormatContent {
  id: DigestFormatId;
  label: string;
  rounds: DigestEmailItem[];
  files: DigestEmailItem[];
  /** How many items this format had before capping. */
  totals: { rounds: number; files: number };
}

export interface DigestContent {
  periodLabel: string;
  /** Per-format sections; formats with nothing new are omitted. */
  formats: DigestFormatContent[];
  /** How many items each kind had before capping, across formats. */
  totals: { files: number; rounds: number };
  /** Window the digest covers, in epoch ms. */
  sinceMs: number;
  untilMs: number;
}
