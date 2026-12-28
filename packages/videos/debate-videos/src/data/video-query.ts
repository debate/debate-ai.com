/**
 * @fileoverview Shared filter/sort/facet semantics for the paginated video
 * feed. The same rules are expressed twice: as SQL in the API route (against
 * the `videos` table) and as the in-memory implementation here, which backs
 * the JSON fallback used before the table has been seeded and is what the
 * unit tests exercise.
 * @module data/video-query
 */

import type {
  LectureCategoryFacet,
  VideoCounts,
  VideoFacets,
  VideoQueryParams,
  VideoSuggestion,
  VideoSuggestionKind,
  VideoSuggestions,
} from "../types/videos";
import type { VideoRow } from "./video-rows";
import { DEMO_CATEGORY_KEY } from "./demo-style";
import { MISCELLANEOUS_CATEGORY } from "./lecture-classifier";
import {
  isOpenPublicKey,
  isOpenPublicRow,
  OPEN_PUBLIC_CATEGORY_KEY,
  OPEN_PUBLIC_CATEGORY_LABEL,
} from "./open-public";
import {
  categoryKeyAliases,
  isRecentlyPublished,
  isUnsortedLecture,
  LEGACY_SEASON,
  MISCELLANEOUS_CATEGORY_KEY,
  normalizeCategoryKey,
} from "./video-rows";

export type {
  VideoSortOrder,
  VideoQueryParams,
  VideoFacets,
  LectureCategoryFacet,
} from "../types/videos";

/** Maximum page size a client may request. */
export const MAX_VIDEO_PAGE_SIZE = 200;

/** Page size used when the request does not specify one. */
export const DEFAULT_VIDEO_PAGE_SIZE = 60;

/**
 * Splits a search string into lowercase tokens; every token must match.
 *
 * @param q - Raw search input.
 * @returns Lowercased whitespace-separated tokens (empty when `q` is blank).
 */
export function searchTokens(q?: string | null): string[] {
  if (!q) return [];
  return q.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Characters treated as word breaks when matching competitor phrases. The SQL
 * backend replaces exactly this list, so both backends agree on every row.
 */
export const COMPETITOR_BREAK_CHARS: readonly string[] = [
  ".", ",", ":", ";", "-", "_", "'", '"', "(", ")", "/", "|", "!", "?", "#", "+", "[", "]",
];

/** Most phrases one request may send, which bounds the size of the SQL. */
export const MAX_COMPETITOR_PHRASES = 12;

/**
 * Lowercases text and turns `&` into `" and "` and every
 * {@link COMPETITOR_BREAK_CHARS} character into a space, then squeezes the
 * resulting double spaces — the form both team labels and phrases are
 * compared in.
 *
 * @param text - A team label, title or phrase.
 */
export function normalizeCompetitorText(text: string): string {
  let out = text.toLowerCase().replace(/&/g, " and ");
  for (const ch of COMPETITOR_BREAK_CHARS) out = out.split(ch).join(" ");
  // Twice, as the SQL does: runs of up to four spaces become one.
  for (let i = 0; i < 2; i++) out = out.split("  ").join(" ");
  return out;
}

/**
 * Cleans the requested phrases: normalized and single-spaced; blanks,
 * duplicates and anything but ASCII letters, digits and spaces dropped;
 * capped at {@link MAX_COMPETITOR_PHRASES}.
 *
 * @param phrases - Raw phrases from the request.
 */
export function competitorPhrases(phrases?: readonly string[] | null): string[] {
  if (!phrases) return [];
  const cleaned = phrases
    .map((p) => normalizeCompetitorText(p).split(/\s+/).filter(Boolean).join(" "))
    // Plain words only: the SQL backend inlines phrases rather than binding them.
    .filter((p) => p.length >= 2 && /^[a-z0-9 ]+$/.test(p));
  return [...new Set(cleaned)].slice(0, MAX_COMPETITOR_PHRASES);
}

/**
 * Whether `phrase` appears in `text` as whole words. A phrase under four
 * characters (circuit shorthand like `"sj"`) must open the text instead, so it
 * cannot match a team's initials (`"Harker SJ"`).
 *
 * @param text - A team label or title; `null` never matches.
 * @param phrase - A phrase from {@link competitorPhrases}.
 */
export function phraseInText(text: string | null, phrase: string): boolean {
  if (!text) return false;
  const norm = normalizeCompetitorText(text);
  if (phrase.length < 4) return `${norm.trimStart()} `.startsWith(`${phrase} `);
  return ` ${norm} `.includes(` ${phrase} `);
}

/**
 * Whether a video is a round one of `phrases` debated in: any phrase in its
 * aff or neg team, or — only when neither team is recorded — in its title.
 *
 * @param row - The video.
 * @param phrases - Output of {@link competitorPhrases}.
 */
export function competitorMatches(
  row: Pick<VideoRow, "affTeam" | "negTeam" | "title">,
  phrases: readonly string[],
): boolean {
  if (phrases.length === 0) return true;
  const fields = row.affTeam || row.negTeam ? [row.affTeam, row.negTeam] : [row.title];
  return phrases.some((phrase) => fields.some((field) => phraseInText(field, phrase)));
}

/**
 * Normalizes the season filter into a numeric season, or `null` for "all".
 *
 * @param year - `"legacy"`, a four-digit year, or an empty value.
 * @returns {@link LEGACY_SEASON} for legacy, the parsed season, else `null`.
 */
export function parseSeasonFilter(year?: string | null): number | null {
  if (!year) return null;
  if (year === "legacy") return LEGACY_SEASON;
  const parsed = Number.parseInt(year, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Collection slugs that are both a lecture category and a numeric debate
 * style (5 WSD, 6 ACC, 9 Congress), so `/videos/wsd` lists the
 * lectures filed under that category and the rounds of that style alike.
 * Parli (style 8 on `/videos/parli`, lectures on `/lectures/parli`),
 * Mock Trial (style 10 on `/videos/mock_trial`, practice lectures on
 * `/lectures/mock_trial`) and Extemp (style 11 `Extemp rounds` on
 * `/videos/extemp`, `Extemp lectures` on `/lectures/extemporaneous`) are
 * intentionally absent so rounds and lectures stay separate shelves.
 * The SQL backend (`video-repository.ts`) applies the same map.
 */
export const STYLE_FOR_CATEGORY_KEY: Readonly<Record<string, number>> = {
  wsd: 5,
  acc: 6,
  congress: 9,
};

/**
 * The format a row is filtered and counted under. A round has its own; a demo
 * debate has one too, but only inside the demo category, where the style
 * dropdown picks between PF demos, Policy demos and so on. Elsewhere a demo is
 * a lecture and a style filter does not reach it.
 */
function styleWithin(row: VideoRow, categoryKey: string | null): number | null {
  if (row.style !== null) return row.style;
  return categoryKey === DEMO_CATEGORY_KEY ? (row.demoStyle ?? null) : null;
}

/**
 * Applies every filter in {@link VideoQueryParams} except pagination.
 *
 * @param rows - Candidate rows.
 * @param params - Filter parameters; pagination and sort fields are ignored.
 * @returns The matching rows, in input order.
 */
export function filterVideoRows(rows: VideoRow[], params: VideoQueryParams): VideoRow[] {
  const tokens = searchTokens(params.q);
  const season = parseSeasonFilter(params.year);
  // Rows carry canonical keys, so an old merged key (`topic_analysis`) is
  // mapped onto the shelf it was folded into.
  const categoryKey = params.categoryKey ? normalizeCategoryKey(params.categoryKey) : null;
  const categoryStyle = categoryKey ? STYLE_FOR_CATEGORY_KEY[categoryKey] : undefined;
  const openPublic = isOpenPublicKey(categoryKey);
  // An empty allow-list matches nothing (an empty history or favourites list),
  // exactly as the API answers it; only `null` means "no id filter".
  const idSet = params.ids ? new Set(params.ids) : null;
  const excludeSet = params.excludeIds && params.excludeIds.length
    ? new Set(params.excludeIds)
    : null;

  const phrases = competitorPhrases(params.competitors);
  const styles = params.styles && params.styles.length ? new Set(params.styles) : null;
  const excludeStyles =
    params.excludeStyles && params.excludeStyles.length ? new Set(params.excludeStyles) : null;
  // Own-page browsing keeps the category: exclude only applies on mixed feeds.
  const excludeCategoryKeys =
    !categoryKey && params.excludeCategories && params.excludeCategories.length
      ? new Set(params.excludeCategories.flatMap((key) => categoryKeyAliases(key)))
      : null;
  const excludeMiscellaneous =
    excludeCategoryKeys !== null && excludeCategoryKeys.has(MISCELLANEOUS_CATEGORY_KEY);

  return rows.filter((row) => {
    if (params.source && params.source !== "all" && row.source !== params.source) return false;
    if (params.lecturesOnly && row.style !== null) return false;
    if (params.topPicksOnly && !row.isTopPick) return false;
    if (
      categoryKey &&
      row.categoryKey !== categoryKey &&
      (categoryStyle === undefined || row.style !== categoryStyle) &&
      !(openPublic && isOpenPublicRow(row)) &&
      !(categoryKey === MISCELLANEOUS_CATEGORY_KEY && isUnsortedLecture(row))
    ) {
      return false;
    }
    if (params.style != null && styleWithin(row, categoryKey) !== params.style) return false;
    if (season !== null && row.seasonYear !== season) return false;
    if (idSet && !idSet.has(row.videoId)) return false;
    if (excludeSet && excludeSet.has(row.videoId)) return false;
    if (excludeStyles) {
      const style = styleWithin(row, categoryKey);
      if (style !== null && excludeStyles.has(style)) return false;
    }
    if (excludeCategoryKeys) {
      if (excludeMiscellaneous && isUnsortedLecture(row)) return false;
      const rowKey = row.categoryKey ? normalizeCategoryKey(row.categoryKey) : null;
      if (rowKey && excludeCategoryKeys.has(rowKey)) return false;
    }
    if (styles) {
      const style = styleWithin(row, categoryKey);
      if (style === null || !styles.has(style)) return false;
    }
    if (phrases.length && !competitorMatches(row, phrases)) return false;
    if (tokens.length && !tokens.every((token) => row.searchText.includes(token))) return false;
    const channelFilter = params.channel?.trim();
    if (channelFilter && row.channel.trim().toLowerCase() !== channelFilter.toLowerCase()) {
      return false;
    }
    if (
      params.tournament &&
      !row.tournament?.toLowerCase().includes(params.tournament.toLowerCase())
    ) {
      return false;
    }
    return true;
  });
}

/** Orders equal-ranked rows by id, so paging never repeats or skips a video. */
function compareIds(a: VideoRow, b: VideoRow): number {
  if (a.videoId === b.videoId) return 0;
  return a.videoId < b.videoId ? -1 : 1;
}

/**
 * Sorts rows in place by the requested order, breaking ties by video id to
 * match the `ORDER BY` the SQL backend uses.
 *
 * @param rows - Rows to sort (mutated and returned).
 * @param sort - `"Views"` for descending view count, anything else for recency.
 * @returns The same array, sorted.
 */
export function sortVideoRows(rows: VideoRow[], sort?: string | null): VideoRow[] {
  if (sort === "Views") {
    return rows.sort((a, b) => b.viewCount - a.viewCount || compareIds(a, b));
  }
  return rows.sort((a, b) => b.publishedMs - a.publishedMs || compareIds(a, b));
}

/**
 * Runs the full query — filter, sort, then slice one page.
 *
 * @param rows - Candidate rows.
 * @param params - See {@link VideoQueryParams}.
 * @returns The page plus the total match count for infinite-scroll bookkeeping.
 */
export function queryVideoRows(
  rows: VideoRow[],
  params: VideoQueryParams,
): { rows: VideoRow[]; total: number } {
  const matched = sortVideoRows(filterVideoRows(rows, params), params.sort);
  const offset = Math.max(0, params.offset ?? 0);
  const limit = clampPageSize(params.limit);
  return { rows: matched.slice(offset, offset + limit), total: matched.length };
}

/**
 * Clamps a requested page size into the range the API will serve.
 *
 * @param limit - Requested size; `undefined`/invalid falls back to the default.
 * @returns A size between 1 and {@link MAX_VIDEO_PAGE_SIZE}.
 */
export function clampPageSize(limit?: number | null): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) return DEFAULT_VIDEO_PAGE_SIZE;
  return Math.min(Math.floor(limit), MAX_VIDEO_PAGE_SIZE);
}

/**
 * Season keys offered by the season dropdown, newest first.
 *
 * @param maxYear - Newest season to include.
 * @returns Year strings from `maxYear` down to 2011.
 */
export function seasonKeys(maxYear: number): string[] {
  const top = Math.max(maxYear, 2011);
  return Array.from({ length: top - 2011 + 1 }, (_, i) => String(top - i));
}

/**
 * Computes the dropdown facet counts.
 *
 * Each dimension ignores its own filter (so the season dropdown keeps showing
 * every season's total while a season is selected) and both ignore the search
 * term, matching the behaviour of the previous client-side count hook.
 *
 * @param rows - Candidate rows.
 * @param params - Active query; `q`, `year`/`style` are applied selectively.
 * @returns See {@link VideoFacets}.
 */
export function computeVideoFacets(rows: VideoRow[], params: VideoQueryParams): VideoFacets {
  const base = filterVideoRows(rows, { ...params, q: null, year: null, style: null });

  const yearCounts: Record<string, number> = {};
  const styleCounts: Record<number, number> = {};

  const categoryKey = params.categoryKey ? normalizeCategoryKey(params.categoryKey) : null;
  const forYears =
    params.style != null ? base.filter((r) => styleWithin(r, categoryKey) === params.style) : base;
  for (const row of forYears) {
    const key = row.seasonYear === LEGACY_SEASON ? "legacy" : String(row.seasonYear);
    yearCounts[key] = (yearCounts[key] ?? 0) + 1;
  }

  const season = parseSeasonFilter(params.year);
  const forStyles = season !== null ? base.filter((r) => r.seasonYear === season) : base;
  for (const row of forStyles) {
    const style = styleWithin(row, categoryKey);
    if (style === null) continue;
    styleCounts[style] = (styleCounts[style] ?? 0) + 1;
  }

  return { yearCounts, styleCounts };
}

/** Category labels that never get their own gallery card. */
export const HIDDEN_LECTURE_CATEGORIES = new Set(["Awards"]);

/** Options for {@link computeLectureCategories}. */
export interface ComputeLectureCategoriesOptions {
  /**
   * Video ids to skip when tallying {@link LectureCategoryFacet.newCount}
   * (watched videos that should clear the yellow badge). Totals still count them.
   */
  excludeVideoIds?: ReadonlySet<string>;
  /**
   * Epoch ms from Clear all new: uploads published at or before this are not
   * new. Totals still count them.
   */
  seenThroughMs?: number;
}

/**
 * New-upload tallies for GOAT / style category badges.
 *
 * @param rows - Library rows.
 * @param nowMs - Clock for the two-week "new" window.
 * @param excludeVideoIds - Watched ids that no longer count as new.
 * @param seenThroughMs - Clear-all watermark; publishes at or before are not new.
 */
export function countNewVideoBadgeFields(
  rows: VideoRow[],
  nowMs: number = Date.now(),
  excludeVideoIds?: ReadonlySet<string>,
  seenThroughMs: number = 0,
): { newTopPicks: number; newByStyle: Record<number, number> } {
  let newTopPicks = 0;
  const newByStyle: Record<number, number> = {};
  for (const row of rows) {
    if (excludeVideoIds?.has(row.videoId)) continue;
    if (!isRecentlyPublished(row.publishedMs, nowMs)) continue;
    if (seenThroughMs > 0 && row.publishedMs <= seenThroughMs) continue;
    if (row.isTopPick) newTopPicks += 1;
    if (row.style !== null) {
      newByStyle[row.style] = (newByStyle[row.style] ?? 0) + 1;
    }
  }
  return { newTopPicks, newByStyle };
}

/** Clock skew allowed when zeroing counts without library rows after Clear all. */
const CLEAR_ALL_SKEW_MS = 60_000;

/**
 * Rebuilds yellow "new" counts so watched / dismissed videos no longer inflate
 * badges. Leaves totals and other meta fields alone.
 *
 * @param counts - Meta counts (totals kept; `new*` replaced when rows exist).
 * @param lectureCategories - Category cards whose `newCount` is replaced.
 * @param rows - Cached library rows; when missing, inputs are returned unchanged
 *   unless Clear all new just stamped a watermark covering "now".
 * @param excludeVideoIds - Watched / dismissed video ids that clear the new badge.
 * @param nowMs - Clock for the two-week window.
 * @param seenThroughMs - Clear-all watermark from results preferences.
 */
export function applyWatchedClearsToNewBadgeCounts(
  counts: VideoCounts,
  lectureCategories: LectureCategoryFacet[],
  rows: VideoRow[] | null | undefined,
  excludeVideoIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
  seenThroughMs: number = 0,
): {
  counts: VideoCounts;
  lectureCategories: LectureCategoryFacet[];
} {
  if (!rows) {
    // Without rows we cannot remap ids → categories, but a Clear-all watermark
    // at/near "now" means nothing in the live window still counts as new.
    if (seenThroughMs > 0 && seenThroughMs >= nowMs - CLEAR_ALL_SKEW_MS) {
      return {
        counts: { ...counts, newTopPicks: 0, newByStyle: {} },
        lectureCategories: lectureCategories.map((cat) => ({ ...cat, newCount: 0 })),
      };
    }
    return { counts, lectureCategories };
  }

  const { newTopPicks, newByStyle } = countNewVideoBadgeFields(
    rows,
    nowMs,
    excludeVideoIds,
    seenThroughMs,
  );
  const recomputed = computeLectureCategories(rows, nowMs, { excludeVideoIds, seenThroughMs });
  const newByKey = new Map(recomputed.map((cat) => [cat.key, cat.newCount]));

  return {
    counts: { ...counts, newTopPicks, newByStyle },
    lectureCategories: lectureCategories.map((cat) => ({
      ...cat,
      newCount: newByKey.get(cat.key) ?? 0,
    })),
  };
}

/**
 * Builds the lecture-category cards (label, slug, size, popularity).
 *
 * @param rows - All video rows.
 * @param nowMs - Clock for the two-week "new" window; defaults to now.
 * @param options - Optional watched-id exclusions for `newCount` only.
 * @returns One entry per lecture category, most popular first.
 */
export function computeLectureCategories(
  rows: VideoRow[],
  nowMs: number = Date.now(),
  options?: ComputeLectureCategoriesOptions,
): LectureCategoryFacet[] {
  const excludeVideoIds = options?.excludeVideoIds;
  const seenThroughMs = options?.seenThroughMs ?? 0;
  const byLabel = new Map<string, LectureCategoryFacet>();

  const openPublic: LectureCategoryFacet = {
    key: OPEN_PUBLIC_CATEGORY_KEY,
    label: OPEN_PUBLIC_CATEGORY_LABEL,
    count: 0,
    newCount: 0,
    maxViews: 0,
  };

  for (const row of rows) {
    const isNew =
      isRecentlyPublished(row.publishedMs, nowMs) &&
      !(seenThroughMs > 0 && row.publishedMs <= seenThroughMs) &&
      !excludeVideoIds?.has(row.videoId);
    // Open Public is a view over two other categories, so a row counts toward
    // its own card and this one.
    if (isOpenPublicRow(row)) {
      openPublic.count += 1;
      if (isNew) openPublic.newCount += 1;
      openPublic.maxViews = Math.max(openPublic.maxViews, row.viewCount);
    }
    // A round normally has no category; one filed under a collection too (an
    // ACC tournament round) counts toward that collection's card, matching
    // what `/videos/<category>` lists.
    // A lecture with no category, or an unknown one, is counted under
    // Miscellaneous instead of being left out (see `isUnsortedLecture`).
    const unsorted = isUnsortedLecture(row);
    const label = unsorted ? MISCELLANEOUS_CATEGORY : row.category;
    const key = unsorted ? MISCELLANEOUS_CATEGORY_KEY : row.categoryKey;
    if (!label || !key) continue;
    if (HIDDEN_LECTURE_CATEGORIES.has(label)) continue;
    const existing = byLabel.get(label);
    if (existing) {
      existing.count += 1;
      if (isNew) existing.newCount += 1;
      existing.maxViews = Math.max(existing.maxViews, row.viewCount);
    } else {
      byLabel.set(label, {
        key,
        label,
        count: 1,
        newCount: isNew ? 1 : 0,
        maxViews: row.viewCount,
      });
    }
  }

  const facets = [...byLabel.values()];
  if (openPublic.count > 0) facets.push(openPublic);
  return facets.sort((a, b) => b.maxViews - a.maxViews);
}

export type { VideoSuggestionKind, VideoSuggestion, VideoSuggestions } from "../types/videos";

/**
 * Search terms offered as keyword suggestions, in the order they are shown. The list
 * is ordered by hand so the suggestions stay a spread of round levels and argument
 * types rather than a run of near-synonyms; every candidate is counted against
 * the library and dropped when nothing matches, so the page only ever suggests
 * searches that return results.
 */
export const SUGGESTED_KEYWORDS: readonly string[] = [
  "Final",
  "Critique",
  "Topicality",
  "Semis",
  "Framework",
  "Quarters",
  "Counterplan",
  "Octas",
  "Disadvantage",
  "Theory",
  "1AC",
  "2NR",
  "Flowing",
  "Novice",
  "Camp",
  "Rebuttal",
  "Doubles",
  "Public Forum",
  "Lincoln Douglas",
  "Philosophy",
  "Round Analysis",
];

/** How many keyword suggestions the autocomplete shows. */
export const MAX_KEYWORD_SUGGESTIONS = 12;

/** How many tournament suggestions the autocomplete shows. */
export const MAX_TOURNAMENT_SUGGESTIONS = 12;

/** Tournament labels that are too generic to be useful as a search suggestion. */
const HIDDEN_TOURNAMENT_SUGGESTIONS = new Set(["n/a", "na", "unknown", "other", "misc"]);

/**
 * Reduces a stored tournament value to the name shared by every edition, so
 * `"NDT 2018"`, `"2019 NDT"` and `"NDT"` all count towards one suggestion.
 *
 * @param value - Tournament value from a row (already year-stripped at the front).
 * @returns The bare tournament name, or `null` when there is nothing usable.
 */
export function normalizeTournamentName(value: string | null | undefined): string | null {
  if (!value) return null;
  const name = value
    .replace(/^\s*(19|20)\d{2}\s+/, "")
    .replace(/[\s,\-–]+(?:(?:19|20)\d{2}|\d{2})\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 3) return null;
  // A row whose tournament is just a year (or any bare number) leaves nothing
  // to search for once the edition is folded away.
  if (/^\d+$/.test(name)) return null;
  if (HIDDEN_TOURNAMENT_SUGGESTIONS.has(name.toLowerCase())) return null;
  return name;
}

/** Orders suggestions by match count, breaking ties alphabetically. */
function compareSuggestions(a: VideoSuggestion, b: VideoSuggestion): number {
  return b.count - a.count || a.label.localeCompare(b.label);
}

/**
 * Ranks tournament suggestions from `(tournament, count)` pairs, which is what both
 * backends can produce cheaply — a `GROUP BY` in SQL, a tally in memory.
 *
 * @param entries - Raw tournament values with their video counts.
 * @param limit - Maximum number of suggestions to keep.
 * @returns Tournament suggestions, biggest first.
 */
export function rankTournamentSuggestions(
  entries: Array<{ tournament: string | null; count: number }>,
  limit: number = MAX_TOURNAMENT_SUGGESTIONS,
): VideoSuggestion[] {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    const name = normalizeTournamentName(entry.tournament);
    if (!name) continue;
    totals.set(name, (totals.get(name) ?? 0) + entry.count);
  }

  return [...totals.entries()]
    .map(([label, count]): VideoSuggestion => ({ label, count, kind: "tournament" }))
    .sort(compareSuggestions)
    .slice(0, Math.max(0, limit));
}

/**
 * Builds the keyword suggestions from per-keyword match counts, dropping the terms
 * the library has no videos for and keeping the curated order.
 *
 * @param counts - Match count per entry of {@link SUGGESTED_KEYWORDS}.
 * @param limit - Maximum number of suggestions to keep.
 * @returns Keyword suggestions, in {@link SUGGESTED_KEYWORDS} order.
 */
export function rankKeywordSuggestions(
  counts: Record<string, number>,
  limit: number = MAX_KEYWORD_SUGGESTIONS,
): VideoSuggestion[] {
  return SUGGESTED_KEYWORDS.map((label): VideoSuggestion => ({
    label,
    count: counts[label] ?? 0,
    kind: "keyword",
  }))
    .filter((suggestion) => suggestion.count > 0)
    .slice(0, Math.max(0, limit));
}

/**
 * Counts the videos each {@link SUGGESTED_KEYWORDS} entry matches, using the
 * same all-tokens-must-match rule as the search box.
 *
 * @param rows - All video rows.
 * @returns Match count keyed by keyword.
 */
export function countKeywordMatches(rows: VideoRow[]): Record<string, number> {
  const tokensByKeyword = SUGGESTED_KEYWORDS.map(
    (keyword) => [keyword, searchTokens(keyword)] as const,
  );
  const counts: Record<string, number> = {};

  for (const [keyword] of tokensByKeyword) counts[keyword] = 0;
  for (const row of rows) {
    for (const [keyword, tokens] of tokensByKeyword) {
      if (tokens.every((token) => row.searchText.includes(token))) counts[keyword] += 1;
    }
  }

  return counts;
}

/**
 * Builds the popular-search suggestions for the video search autocomplete.
 *
 * @param rows - All video rows.
 * @returns See {@link VideoSuggestions}.
 */
export function computeVideoSuggestions(rows: VideoRow[]): VideoSuggestions {
  const tournamentCounts = new Map<string, number>();
  for (const row of rows) {
    if (!row.tournament) continue;
    tournamentCounts.set(row.tournament, (tournamentCounts.get(row.tournament) ?? 0) + 1);
  }

  return {
    keywords: rankKeywordSuggestions(countKeywordMatches(rows)),
    tournaments: rankTournamentSuggestions(
      [...tournamentCounts.entries()].map(([tournament, count]) => ({ tournament, count })),
    ),
  };
}
