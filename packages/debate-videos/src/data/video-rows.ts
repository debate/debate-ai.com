/**
 * @fileoverview Conversion between the compact video tuples stored in the
 * `data/videos/*.json` assets and the flat row shape used by the `videos`
 * SQL table (local SQLite in development, Cloudflare D1 in production).
 *
 * The JSON files remain the source of truth that the YouTube sync writes to;
 * the SQL table is the queryable projection of them that the paginated
 * `/api/videos` endpoint serves from.
 * @module data/video-rows
 */

import {
  classifyRoundCollection,
  LECTURE_CATEGORIES,
  LEGACY_LECTURE_CATEGORIES,
  MISCELLANEOUS_CATEGORY,
  ruleLectureCategory,
} from "./lecture-classifier";
import { assignVideoStacks } from "./video-stacks";
import { asDebateStyle, DEMO_STYLE_TUPLE_SLOT, resolveDemoStyle } from "./demo-style";

/**
 * Positional video record as stored in the JSON assets and consumed by the UI.
 *
 * `[videoId, title, date, channel, viewCount, description, style|category,
 *   tournament, roundLevel, affTeam, negTeam, affWin, judgeDecision, arg1AC,
 *   arg2NR, isTopPick, speechDocsUrl, seasonYear, stackKey, stackPosition,
 *   computedTitle, demoStyle]`
 */
export type VideoTuple = any[];

/** Which JSON asset family a row was ingested from. */
export type VideoSource = "round" | "lecture";

/** Flat, column-per-field representation of a single video. */
export interface VideoRow {
  /** YouTube video id — primary key. */
  videoId: string;
  /** `"round"` for the `rounds-*.json` assets, `"lecture"` for `debate-lectures.json`. */
  source: VideoSource;
  title: string;
  /** Publish date string exactly as stored in the JSON, usually `YYYY-MM-DD`. */
  publishedAt: string;
  /**
   * {@link VideoRow.publishedAt} parsed to epoch milliseconds (`0` when
   * unparseable). Recency sorting orders by this, because a few rows carry
   * long-form dates that would sort wrongly as text.
   */
  publishedMs: number;
  channel: string;
  viewCount: number;
  description: string;
  /** Numeric debate style (1 Policy, 2 PF, 3 LD, 4 College, 5 WSD, 6 ACC, 7 Misc, 8 Parli, 9 Congress, 10 Mock Trial); `null` for lectures. */
  style: number | null;
  /**
   * Lecture category label (e.g. `"Demo Debates"`). `null` for rounds, except
   * a round filed under a collection too (ACC tournament rounds, see
   * `classifyRoundCollection`).
   */
  category: string | null;
  /** URL-safe form of {@link VideoRow.category}, e.g. `"demo_debates"`. */
  categoryKey: string | null;
  tournament: string | null;
  roundLevel: string | null;
  affTeam: string | null;
  negTeam: string | null;
  affWin: boolean | null;
  judgeDecision: string | null;
  arg1ac: string | null;
  arg2nr: string | null;
  /** Whether the video is flagged as a top pick (tuple flag or top-picks list). */
  isTopPick: boolean;
  speechDocsUrl: string | null;
  /**
   * Competition season the publish date falls in — the season runs from
   * July 1st of `year - 1` to July 1st of `year`. `0` marks legacy content
   * published before July 1st 2010 (and unparseable dates).
   */
  seasonYear: number;
  /**
   * Id of the stacked playlist this video belongs to — the group's primary
   * member's own video id — or `null` when it stands alone. Set by
   * `assignVideoStacks`; see `video-stacks.ts` for what makes a stack.
   */
  stackKey: string | null;
  /** Zero-based position within {@link VideoRow.stackKey}'s stack; `0` when unstacked. */
  stackPosition: number;
  /** Lowercased `title + channel + description`, used for `LIKE` search. */
  searchText: string;
  /**
   * The aff team's debaters' last names, lowercased and hyphen-joined
   * (e.g. `"gallow-stern"`), saved alongside the short code for SQL lookups.
   * `null` when the long version isn't known.
   */
  affTeamLong: string | null;
  /** The neg team's equivalent long version. */
  negTeamLong: string | null;
  /**
   * The round's standardized title (`"2026 Harvard Quarters: Iowa #6 Eltyeb &
   * Weimar vs Emory #1 Gallagher & Young"`), filled by the computed-titles
   * fill; see `lib/computed-title.ts`. `null` for lectures and until filled.
   * Optional so rows built before it existed still type-check.
   */
  computedTitle?: string | null;
  /**
   * The format of a "Demo Debates" lecture (a `DebateStyle`), which is what
   * makes its watch page a round page; see `demo-style.ts`. In the table it is
   * the admin's pick (`videos.demo_style`); on a row built from a tuple it is
   * the resolved format, the title's guess when nobody picked. `null` for every
   * video that is not an unstyled demo.
   */
  demoStyle?: number | null;
}

/** Season boundary: everything published before this date is "legacy". */
export const LEGACY_CUTOFF = "2010-07-01";

/** Sentinel {@link VideoRow.seasonYear} value for pre-2010 (legacy) videos. */
export const LEGACY_SEASON = 0;

/**
 * Normalizes a lecture category label into the URL slug used by
 * `/videos/[category]` and the category gallery cards.
 *
 * @param label - Human-readable category label.
 * @returns Lowercased key with whitespace, `&` and `/` collapsed to underscores.
 */
export function normalizeCategoryKey(label: string): string {
  const key = label
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[&/]/g, "_");
  return CATEGORY_KEY_ALIASES[key] ?? key;
}

/**
 * Lecture category labels folded into another category. The library used to
 * show "Topic Analysis" and "Topic Lectures" as two shelves of the same kind
 * of video; both now read as "Topic Lectures". Rows already stored under an
 * old label keep it in the table, so readers map it on the way out.
 */
export const CATEGORY_LABEL_ALIASES: Readonly<Record<string, string>> = {
  "Topic Analysis": "Topic Lectures",
  "Lincoln-Douglas": "LD Lectures",
};

/** {@link CATEGORY_LABEL_ALIASES} in slug form, e.g. `topic_analysis` -> `topic_lectures`. */
const CATEGORY_KEY_ALIASES: Readonly<Record<string, string>> = {
  topic_analysis: "topic_lectures",
  "lincoln-douglas": "ld_lectures",
  lincoln_douglas: "ld_lectures",
};

/**
 * Maps a lecture category label onto the category it was merged into.
 *
 * @param label - Stored category label.
 * @returns The merged label, or `label` itself when it was never merged.
 */
export function canonicalCategoryLabel(label: string): string {
  return CATEGORY_LABEL_ALIASES[label] ?? label;
}

/** The slug of the Miscellaneous shelf, `miscellaneous` (`/lectures/miscellaneous`). */
export const MISCELLANEOUS_CATEGORY_KEY = normalizeCategoryKey(MISCELLANEOUS_CATEGORY);

/**
 * The slug of every lecture category the library knows: the classifier's own
 * ({@link LECTURE_CATEGORIES}) and the older ones still stored
 * ({@link LEGACY_LECTURE_CATEGORIES}). A lecture whose stored key is not one of
 * these is unsorted and is counted under Miscellaneous.
 */
export const KNOWN_LECTURE_CATEGORY_KEYS: readonly string[] = [
  ...new Set([...LECTURE_CATEGORIES, ...LEGACY_LECTURE_CATEGORIES].map((label) => normalizeCategoryKey(label))),
];

const KNOWN_KEY_SET: ReadonlySet<string> = new Set(KNOWN_LECTURE_CATEGORY_KEYS);

/**
 * Whether a lecture (a row with no debate style) is unsorted: it has no
 * category, or one that is not a known shelf. Rounds are never unsorted — they
 * live under their format. These lectures show on the Miscellaneous shelf and
 * in its count, though their stored category stays as it is, so the watch
 * paths already built from it keep working.
 */
export function isUnsortedLecture(row: { style: number | null; categoryKey: string | null }): boolean {
  if (row.style !== null) return false;
  return !row.categoryKey || !KNOWN_KEY_SET.has(normalizeCategoryKey(row.categoryKey));
}

/**
 * Every stored `category_key` that belongs to a (canonical) category key —
 * the key itself plus any old keys merged into it — so a filter on
 * `topic_lectures` still finds rows stored as `topic_analysis`.
 *
 * @param key - Category key; old keys are canonicalized first.
 * @returns The canonical key followed by its aliases.
 */
export function categoryKeyAliases(key: string): string[] {
  const canonical = normalizeCategoryKey(key);
  const aliases = Object.keys(CATEGORY_KEY_ALIASES).filter(
    (alias) => CATEGORY_KEY_ALIASES[alias] === canonical,
  );
  return [canonical, ...aliases];
}

/**
 * Parses a publish date to epoch milliseconds.
 *
 * @param date - Publish date string; anything `Date` can parse.
 * @returns Epoch milliseconds, or `0` when the date cannot be parsed.
 */
export function publishedMsForDate(date: string): number {
  const time = new Date(date).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** How long a video stays "new" on category links: one month (30 days). */
export const NEW_VIDEO_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Whether a video's publish time falls in the last month.
 *
 * Unparseable dates (`publishedMs` of `0`) never count as new. Category
 * badges also drop a video once the viewer has watched it (watch history
 * ids passed through `applyWatchedClearsToNewBadgeCounts`).
 *
 * @param publishedMs - Epoch ms from {@link publishedMsForDate} / the `videos` row.
 * @param nowMs - Clock to measure against; defaults to now (tests pass a fixed value).
 */
export function isRecentlyPublished(publishedMs: number, nowMs: number = Date.now()): boolean {
  return publishedMs > 0 && publishedMs >= nowMs - NEW_VIDEO_WINDOW_MS;
}

/**
 * Maps a publish date onto its competition season.
 *
 * @param date - Publish date string; anything `Date` can parse.
 * @returns The season year, or {@link LEGACY_SEASON} for pre-2010 / invalid dates.
 */
export function seasonYearForDate(date: string): number {
  const parsed = new Date(date);
  const time = parsed.getTime();
  if (Number.isNaN(time)) return LEGACY_SEASON;
  if (time < new Date(LEGACY_CUTOFF).getTime()) return LEGACY_SEASON;
  // Months are 0-indexed: July (6) starts the next season, matching the
  // leaderboard's `currentSeasonYear`, so a July 2026 round reads as 26-27
  // rather than joining the season that closed in June.
  return parsed.getUTCFullYear() + (parsed.getUTCMonth() >= 6 ? 1 : 0);
}

/** Coerces a tuple slot into a trimmed string, or `null` when absent/blank. */
function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Converts debaters' last names to the SQL long version: lowercased,
 * hyphen-joined. `"Gallow & Stern"` → `"gallow-stern"`. `"Daswani"` → `"daswani"`.
 */
export function teamLongName(names: string | null | undefined): string | null {
  if (!names) return null;
  return names
    .split(/\s*(?:&|\/| and )\s*/i)
    .map((part) => part.trim().toLowerCase().replace(/[^a-z0-9'-]/g, ""))
    .filter(Boolean)
    .join("-") || null;
}

/**
 * Strips the year from a tournament name, wherever it sits — `"2019 Loyola"`,
 * `"Wake Forest 2009"`, `"Harvard 2024 Invitational"`, `"2023-24 Glenbrooks"`,
 * `"Greenhill '24"`, `"TOC21"` all lose it. The year is redundant now that
 * {@link seasonYearForDate} backs a dedicated season column, so tournament
 * names are saved and shown without one: every write to `videos.tournament`
 * and `youtube_round_videos.tournament` goes through here, and
 * `lib/videos/strip-tournament-years.ts` (in the app) cleans rows saved
 * before that.
 *
 * Only four-digit 19xx/20xx years, season ranges built from them, an
 * apostrophe year at the end, and a two-digit year glued to a short
 * championship code (TOC, NDT, CEDA, NSDA, NCFL, Nats) are removed — other
 * numbers in a name are left alone.
 *
 * @param value - The tournament name as parsed, typed or stored.
 * @returns The name without its year, or `null` when nothing is left.
 */
export function stripTournamentYear(value: string | null): string | null;
export function stripTournamentYear(value: string | null | undefined): string | null | undefined;
export function stripTournamentYear(value: string | null | undefined): string | null | undefined {
  if (!value) return value;
  const stripped = value
    // Season ranges: "2023-24", "2023–2024", "2023/24".
    .replace(/(?<![\d])(?:19|20)\d{2}\s*[-–/]\s*(?:(?:19|20)\d{2}|\d{2})(?![\d])/g, " ")
    // A plain four-digit year anywhere in the name.
    .replace(/(?<![\w])(?:19|20)\d{2}(?![\w])/g, " ")
    // A two-digit year glued to a championship code: "TOC21", "Nats 18", "NDT'09".
    .replace(/\b(TOC|NDT|CEDA|NSDA|NCFL|Nats)\s*'?\d{2}\b/gi, "$1")
    // An apostrophe year at the end: "Greenhill '24".
    .replace(/\s+['’]\d{2}\s*$/, " ")
    // Brackets the year leaves empty: "Harvard (2024)".
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    // Separators the year leaves dangling at either end: "Harvard -", ", TOC".
    .replace(/^[\s,\-–—|:]+|[\s,\-–—|:]+$/g, "")
    .trim();
  return stripped.length > 0 ? stripped : null;
}

/**
 * Formats a {@link VideoRow.seasonYear} as the `"24-25"` label the UI shows,
 * or `"Legacy"` for {@link LEGACY_SEASON}.
 */
export function formatSeasonLabel(seasonYear: number): string {
  if (!seasonYear) return "Legacy";
  const { startDigits, endDigits } = seasonYearDigits(seasonYear);
  return `${startDigits}-${endDigits}`;
}

/**
 * The two-digit halves of a competition season, and which half matches the
 * publish calendar year (the "active" / big digit in the date badge).
 *
 * A season ending in 2027 is `26-27`. A November 2026 round emphasizes `26`;
 * a February 2027 round emphasizes `27`. When the publish year falls outside
 * the span, the season's end year stays big (the year the season is named for).
 */
export function seasonYearDigits(
  seasonYear: number,
  activeYear?: number,
): {
  startDigits: string
  endDigits: string
  /** Which half of the season label uses the larger type. */
  emphasize: "start" | "end"
} {
  const end = seasonYear % 100
  const start = (seasonYear - 1) % 100
  const startDigits = String(start).padStart(2, "0")
  const endDigits = String(end).padStart(2, "0")
  const seasonStart = seasonYear - 1
  const emphasize: "start" | "end" =
    activeYear !== undefined && activeYear === seasonStart ? "start" : "end"
  return { startDigits, endDigits, emphasize }
}

/**
 * Converts one JSON tuple into a {@link VideoRow}.
 *
 * @param tuple - Positional record from a `data/videos/*.json` asset.
 * @param source - Which asset family the tuple came from.
 * @param topPickIds - Ids listed in `debate-top-picks.json`.
 * @returns The flat row, or `null` when the tuple carries no video id.
 */
export function tupleToVideoRow(
  tuple: VideoTuple,
  source: VideoSource,
  topPickIds?: Set<string>,
): VideoRow | null {
  const videoId = typeof tuple?.[0] === "string" ? tuple[0].trim() : "";
  if (!videoId) return null;

  const styleOrCategory = tuple[6];
  const style = typeof styleOrCategory === "number" ? styleOrCategory : null;
  const rawCategory = typeof styleOrCategory === "string" ? str(styleOrCategory) : null;
  const title = typeof tuple[1] === "string" ? tuple[1] : "";
  const channel = typeof tuple[3] === "string" ? tuple[3] : "";
  const description = typeof tuple[5] === "string" ? tuple[5] : "";
  const channelCategory = style === null ? ruleLectureCategory(title, description, channel) : null;
  const category = channelCategory
    ?? (rawCategory
      ? canonicalCategoryLabel(rawCategory)
      : style !== null
        ? classifyRoundCollection(title, channel)
        : null);
  const publishedAt = typeof tuple[2] === "string" ? tuple[2] : "";
  const computedTitle = typeof tuple[20] === "string" && tuple[20] !== "" ? tuple[20] : null;
  const demoStyle = resolveDemoStyle({
    style,
    category,
    title,
    demoStyle: asDebateStyle(tuple[DEMO_STYLE_TUPLE_SLOT]),
  });

  return {
    videoId,
    source,
    title,
    publishedAt,
    publishedMs: publishedMsForDate(publishedAt),
    channel,
    viewCount: typeof tuple[4] === "number" ? tuple[4] : 0,
    description,
    style,
    category,
    categoryKey: category ? normalizeCategoryKey(category) : null,
    tournament: stripTournamentYear(str(tuple[7])),
    roundLevel: str(tuple[8]),
    affTeam: str(tuple[9]),
    negTeam: str(tuple[10]),
    affWin: typeof tuple[11] === "boolean" ? tuple[11] : null,
    judgeDecision: str(tuple[12]),
    arg1ac: str(tuple[13]),
    arg2nr: str(tuple[14]),
    isTopPick: tuple[15] === true || !!topPickIds?.has(videoId),
    speechDocsUrl: str(tuple[16]),
    seasonYear: seasonYearForDate(publishedAt),
    // Stacks are a property of the library as a whole (they join two rows), so
    // they cannot be read off one tuple: `buildVideoRows` fills these in once
    // every row exists.
    stackKey: null,
    stackPosition: 0,
    // The long team-name versions (lowercased, hyphen-joined last names) are
    // not carried by the JSON tuples; they are populated separately when the
    // rankings lookup has resolved them. `null` here means "not yet known".
    affTeamLong: null,
    negTeamLong: null,
    // Not in the JSON assets either; only the client's index tuples carry it
    // (slot 20), and search should find a video by it there too.
    computedTitle,
    demoStyle,
    searchText: `${title} ${channel} ${description}${computedTitle ? ` ${computedTitle}` : ""}`.toLowerCase(),
  };
}

/**
 * Converts a row back into the positional tuple the video UI expects.
 *
 * Trailing empty slots are dropped so paged responses stay small; the UI reads
 * missing indices as `undefined`, which is how short tuples already behave in
 * the JSON assets. `seasonYear` (tuple index 17) is always kept, so it stops
 * the trim at index 18 for every row — a single extra number is a cheap
 * trade-off for a sortable, displayable season on every video. The two stack
 * slots after it (18, 19) are null for a video in no stack, so they trim away
 * again for the overwhelming majority of rows.
 *
 * @param row - Flat row, typically a `videos` table record.
 * @returns The positional tuple, trimmed to its last meaningful slot.
 */
export function videoRowToTuple(row: VideoRow): VideoTuple {
  const tuple: VideoTuple = [
    row.videoId,
    row.title,
    row.publishedAt,
    row.channel,
    row.viewCount,
    row.description,
    row.style ?? (row.category ? canonicalCategoryLabel(row.category) : null),
    // Defensively re-stripped here (not just in `tupleToVideoRow`) so rows
    // seeded before `stripTournamentYear` existed still render clean.
    stripTournamentYear(row.tournament),
    row.roundLevel,
    row.affTeam,
    row.negTeam,
    row.affWin,
    row.judgeDecision,
    row.arg1ac,
    row.arg2nr,
    row.isTopPick || null,
    row.speechDocsUrl,
    row.seasonYear,
    row.stackKey ?? null,
    // Only meaningful alongside a key; `null` without one so an unstacked
    // video's tuple still trims back to its old length.
    row.stackKey ? row.stackPosition : null,
    row.computedTitle ?? null,
    // The stored pick, or the title's guess for a demo nobody has classified.
    resolveDemoStyle(row),
  ];

  // Keep the first seven slots (the fields every consumer reads) and drop
  // trailing nulls so a 100-video page does not ship thousands of `null`s.
  let end = tuple.length;
  while (end > 7 && (tuple[end - 1] === null || tuple[end - 1] === undefined)) end--;
  return tuple.slice(0, end);
}

/** A `data/videos/*.json` asset: a `data` array of tuples. */
export interface VideoAsset {
  data: VideoTuple[];
}

/** The JSON assets that make up the video library. */
export interface VideoAssets {
  /** Round assets — `rounds-policy`, `rounds-pf`, `rounds-ld`, `rounds-college`. */
  rounds: VideoAsset[];
  /** The lectures asset. */
  lectures: VideoAsset;
  /** `debate-top-picks.json` — a flat array of video ids. */
  topPicks: { data: string[] };
}

/**
 * Builds the full de-duplicated row set from the JSON assets.
 *
 * Rounds are ingested first, so a video appearing in both a rounds asset and
 * the lectures asset keeps its round metadata — matching the existing
 * `dedupeById` behaviour of the old `/api/videos` response.
 *
 * Rows come back stamped with their stacked-playlist membership (see
 * `video-stacks.ts`), which the SQL projection stores and the JSON fallback
 * therefore matches without a second pass.
 *
 * @param assets - See {@link VideoAssets}.
 * @returns One row per unique video id, in ingest order.
 */
export function buildVideoRows(assets: VideoAssets): VideoRow[] {
  const topPickIds = new Set(assets.topPicks?.data ?? []);
  const byId = new Map<string, VideoRow>();

  const ingest = (tuples: VideoTuple[], source: VideoSource) => {
    for (const tuple of tuples) {
      const row = tupleToVideoRow(tuple, source, topPickIds);
      if (row && !byId.has(row.videoId)) byId.set(row.videoId, row);
    }
  };

  for (const asset of assets.rounds) ingest(asset?.data ?? [], "round");
  ingest(assets.lectures?.data ?? [], "lecture");

  const rows = [...byId.values()];
  // Stacks join two rows through a link in one row's description, so they can
  // only be resolved once every row exists — which is here, not in
  // `tupleToVideoRow`.
  assignVideoStacks(rows);
  return rows;
}
