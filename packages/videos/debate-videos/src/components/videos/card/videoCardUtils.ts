/**
 * @fileoverview Utility functions and constants for video card styling and metadata
 */

import { IconSchoolToc } from "@debate-ai/icons/schools";
import {
  formatTopicItemTooltip,
  getStyleTopicItems,
  getStyleTopicText,
  pickSeasonalTopicItem,
} from "@debate-ai/rankings/src/topics/debate-topics";
import type { TopicType } from "../../../types/videos";
import { DEBATE_STYLE_LABELS } from "../../../types/videos";

export const STYLE_COLORS: Record<number, string> = {
  2: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
  3: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
  1: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  4: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  5: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  6: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
  8: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300",
  9: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300",
  10: "bg-stone-100 text-stone-700 dark:bg-stone-900/40 dark:text-stone-300",
  11: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300",
  7: "bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
};

export const TOURNAMENT_COLORS: Record<number, string> = {
  2: "bg-rose-900/80 border-rose-400/90 text-rose-300",
  3: "bg-purple-900/80 border-purple-400/90 text-purple-300",
  1: "bg-amber-900/80 border-amber-400/90 text-amber-300",
  4: "bg-emerald-900/80 border-emerald-400/90 text-emerald-300",
  5: "bg-sky-900/80 border-sky-400/90 text-sky-300",
  6: "bg-orange-900/80 border-orange-400/90 text-orange-300",
  8: "bg-teal-900/80 border-teal-400/90 text-teal-300",
  9: "bg-indigo-900/80 border-indigo-400/90 text-indigo-300",
  10: "bg-stone-800/80 border-stone-400/90 text-stone-300",
  11: "bg-cyan-900/80 border-cyan-400/90 text-cyan-300",
  7: "bg-slate-800/80 border-slate-400/90 text-slate-300",
};

/**
 * The Tournament of Champions logo (debate-icons `organizations/toc.png`) as a URL
 * string. The bundler may hand back a `StaticImageData` object instead of a
 * URL, which a plain `<img src>` would render as "[object Object]".
 */
export const TOC_TOURNAMENT_IMAGE: string =
  typeof IconSchoolToc === "string" ? IconSchoolToc : (IconSchoolToc as { src: string }).src;

export function isTOCTournament(tournament: string | undefined): boolean {
  if (!tournament) return false;
  const base = tournament.replace(/\s*\(.+\)/, "").trim();
  return base === "TOC";
}

/** Bracket size and round name of each elimination round the watch page header badges. */
const ELIM_BADGE_PARTS: Record<string, { top: string; name: string }> = {
  semis: { top: "Top 4", name: "Semis" },
  quarters: { top: "Top 8", name: "Quarters" },
  octas: { top: "Top 16", name: "Octos" },
  octos: { top: "Top 16", name: "Octos" },
  doubles: { top: "Top 32", name: "Doubles" },
  triples: { top: "Top 64", name: "Triples" },
};

/**
 * A standard round label (`displayRoundLevel` output) split into the bracket
 * size and the round name, so the watch page header can stack them on two
 * rows: `"Doubles"` → `{ top: "Top 32", name: "Doubles" }`. Prelims and
 * finals have no bracket size (`top: null`) and keep their label.
 */
export function splitElimBadgeLabel(roundLabel: string): { top: string | null; name: string } {
  const parts = ELIM_BADGE_PARTS[roundLabel.toLowerCase().trim()];
  return parts ?? { top: null, name: roundLabel };
}

/** One-line form of {@link splitElimBadgeLabel}, e.g. `"Top 32 Doubles"`. */
export function formatElimBadgeLabel(roundLabel: string): string {
  const { top, name } = splitElimBadgeLabel(roundLabel);
  return top ? `${top} ${name}` : name;
}

export function getRoundBadgeColor(roundLevel: string) {
  const round = roundLevel.toLowerCase().trim();
  if (
    round === "finals" ||
    round === "final" ||
    round === "champ" ||
    round === "1st"
  ) {
    return "border-amber-400 bg-amber-400 text-amber-950 dark:border-amber-500 dark:bg-amber-600 dark:text-amber-50 hover:bg-amber-500 dark:hover:bg-amber-500";
  }
  if (round.includes("semi")) {
    return "border-yellow-400 bg-yellow-400 text-yellow-950 dark:border-yellow-500 dark:bg-yellow-500 dark:text-yellow-50 hover:bg-yellow-500 dark:hover:bg-yellow-400";
  }
  if (round.includes("quarter")) {
    return "border-yellow-300 bg-yellow-300 text-yellow-900 dark:border-yellow-400 dark:bg-yellow-400 dark:text-yellow-950 hover:bg-yellow-400 dark:hover:bg-yellow-300";
  }
  if (round.includes("octo") || round.includes("octa")) {
    return "border-yellow-200 bg-yellow-200 text-yellow-800 dark:border-yellow-300 dark:bg-yellow-300 dark:text-yellow-900 hover:bg-yellow-300 dark:hover:bg-yellow-200";
  }
  if (round.includes("double") || round.includes("triple")) {
    return "border-yellow-100 bg-yellow-50 text-yellow-700 dark:border-yellow-200 dark:bg-yellow-100 dark:text-yellow-800 hover:bg-yellow-200 dark:hover:bg-yellow-50";
  }
  return "border-amber-100 bg-amber-50/50 text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40";
}

/**
 * Topic text for a video's "T" tooltip.
 *
 * For LD/PF, pass `monthShort` (e.g. `"Nov"` from the publish date) so the
 * tooltip floats only the monthly topic in force — with its emoji — instead of
 * the full multi-month season list.
 *
 * @param year - Competition season end year (or calendar year for legacy lookups).
 * @param style - Debate style number.
 * @param topics - Loaded `debate-topics.json` rows.
 * @param monthShort - Optional short/full publish month for LD/PF selection.
 */
export function getYearTopic(
  year: number,
  style: number | undefined,
  topics?: TopicType[],
  monthShort?: string,
): string | undefined {
  if (!year || !topics) return undefined;
  const topicEntry = topics.find((t) => Number(t.year) === year);
  if (!topicEntry) return undefined;
  if ((style === 2 || style === 3) && monthShort) {
    const items = getStyleTopicItems(topicEntry, style);
    if (items.length === 0) return undefined;
    const item = pickSeasonalTopicItem(items, monthShort);
    return item ? formatTopicItemTooltip(item) : undefined;
  }
  return getStyleTopicText(topicEntry, style);
}

/**
 * Cached date formatters.
 *
 * `toLocaleDateString(locale, options)` builds a fresh `Intl.DateTimeFormat`
 * on every call, which is the expensive part. A grid renders three dates per
 * card and holds hundreds of cards once the user has paged through the
 * library, so building those formatters once is worth the indirection.
 */
const FULL_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", { month: "short" });

/**
 * Formats a video's publication date for a card or row.
 *
 * @param date - The raw date string from the video row.
 * @param style - `"full"` for "Mar 3, 2026", `"month"` for just "Mar".
 * @param fallback - Returned for a date that does not parse.
 * @returns The formatted date.
 */
export function formatVideoDate(
  date: string,
  style: "full" | "month" = "full",
  fallback = "",
): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return style === "month"
    ? MONTH_FORMATTER.format(parsed)
    : FULL_DATE_FORMATTER.format(parsed);
}

/**
 * One color per month (index 0 = January) for the month badge under a round's
 * year on the watch page header, in the same dark glass style as
 * {@link TOURNAMENT_COLORS}. Neighbouring months get distinct hues so a
 * glance tells November from December.
 */
export const MONTH_BADGE_COLORS: readonly string[] = [
  "bg-sky-900/80 border-sky-400/90 text-sky-300",
  "bg-pink-900/80 border-pink-400/90 text-pink-300",
  "bg-emerald-900/80 border-emerald-400/90 text-emerald-300",
  "bg-lime-900/80 border-lime-400/90 text-lime-300",
  "bg-fuchsia-900/80 border-fuchsia-400/90 text-fuchsia-300",
  "bg-yellow-900/80 border-yellow-400/90 text-yellow-300",
  "bg-red-900/80 border-red-400/90 text-red-300",
  "bg-teal-900/80 border-teal-400/90 text-teal-300",
  "bg-indigo-900/80 border-indigo-400/90 text-indigo-300",
  "bg-orange-900/80 border-orange-400/90 text-orange-300",
  "bg-amber-900/80 border-amber-400/90 text-amber-300",
  "bg-cyan-900/80 border-cyan-400/90 text-cyan-300",
];

/**
 * The month badge's color for a video's publication date.
 *
 * @param date - The raw date string from the video row.
 * @returns A class string from {@link MONTH_BADGE_COLORS}, or `undefined` for
 *   a date that does not parse.
 */
export function getMonthBadgeColor(date: string): string | undefined {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return MONTH_BADGE_COLORS[parsed.getMonth()];
}

export { DEBATE_STYLE_LABELS };

export { getTournamentBadge, getTournamentLogo, hasTournamentLogo } from "./tournamentLogos";

/**
 * YouTube answers a removed or private video's thumbnail with a 404 that
 * still carries a 120×90 grey placeholder, so the image loads instead of
 * firing `error`. `mqdefault` is 320×180, so that size means "no thumbnail".
 */
export function isYouTubePlaceholder(img: HTMLImageElement): boolean {
  return img.naturalWidth === 120 && img.naturalHeight === 90
}
