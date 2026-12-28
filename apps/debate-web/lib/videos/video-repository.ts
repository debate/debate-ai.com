/**
 * @fileoverview Read side of the video library.
 *
 * Serves paginated video pages and the small metadata payload from the
 * `videos` SQL table (Cloudflare D1 in production, local SQLite via libSQL in
 * development), falling back to the JSON assets whenever the table is missing,
 * unreachable, or not yet seeded. Both paths return identical shapes, so the
 * client never has to care which one answered.
 * @module lib/videos/video-repository
 */

import { cache } from "react";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, notInArray, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { videos } from "@/lib/database/schema";
import { unsortedLectureCondition } from "./unsorted-lecture";
import { MISCELLANEOUS_CATEGORY } from "@debate-ai/videos/src/data/lecture-classifier";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { isD1Overloaded } from "@/lib/database/errors";
import { withD1Timeout } from "@/lib/database/d1-retry";
import {
  canonicalCategoryLabel,
  categoryKeyAliases,
  isRecentlyPublished,
  KNOWN_LECTURE_CATEGORY_KEYS,
  MISCELLANEOUS_CATEGORY_KEY,
  NEW_VIDEO_WINDOW_MS,
  normalizeCategoryKey,
  stripTournamentYear,
  videoRowToTuple,
  type VideoRow,
  type VideoTuple,
} from "@debate-ai/videos/src/data/video-rows";
import {
  RELATED_VIDEO_PAGE_SIZE,
  relatedPassesForVideo,
  type RelatedVideoCategoryKey,
  type RelatedVideoEntry,
  type RelatedVideosPage,
} from "@debate-ai/videos/src/data/related-videos";
import {
  clampPageSize,
  COMPETITOR_BREAK_CHARS,
  competitorPhrases,
  MAX_VIDEO_PAGE_SIZE,
  computeLectureCategories,
  computeVideoFacets,
  computeVideoSuggestions,
  filterVideoRows,
  parseSeasonFilter,
  queryVideoRows,
  rankKeywordSuggestions,
  rankTournamentSuggestions,
  searchTokens,
  STYLE_FOR_CATEGORY_KEY,
  SUGGESTED_KEYWORDS,
  type LectureCategoryFacet,
  type VideoFacets,
  type VideoQueryParams,
  type VideoSuggestions,
} from "@debate-ai/videos/src/data/video-query";
import {
  VIDEO_INDEX_FORMAT_VERSION,
  videoRowToIndexTuple,
  type VideoIndexResponse,
} from "@debate-ai/videos/src/data/video-index";
import { DEMO_CATEGORY_KEY, DEMO_STYLE_PHRASES } from "@debate-ai/videos/src/data/demo-style";
import {
  isOpenPublicKey,
  OPEN_PUBLIC_CATEGORY_KEY,
  OPEN_PUBLIC_CATEGORY_LABEL,
  SUPER_DEBATE_CATEGORY_KEY,
  UNT_PHRASES,
} from "@debate-ai/videos/src/data/open-public";
import { getVideoRowsFromJson } from "@debate-ai/webview/lib/videos/video-json-source";
import {
  legacyVideoRouteHref,
  parseFormatSegment,
  parseSeasonSegment,
  parseSpeechRouteSuffix,
  previousVideoRouteHref,
  shortRoundSegment,
  untitledVideoRouteHref,
  slugifyVideoTitle,
  videoLibraryRouteHref,
  videoRouteHref,
  type VideoRouteParts,
  type VideoType,
} from "@debate-ai/videos";

/** Which backend answered a request — surfaced for debugging. */
export type VideoBackend = "sql" | "json";

/** One video's address and last change, as a sitemap needs it. */
export interface VideoSitemapEntry {
  /** The video's canonical path, e.g. `/videos/2022/ndt/finals/dartmouth-sv-michigan-pr`. */
  path: string;
  /** When the row last changed, for `<lastmod>`; `null` when it cannot be read. */
  lastModified: Date | null;
}

/**
 * Every video's canonical path and last-modified date, for the sitemap.
 *
 * A dedicated read rather than a walk over {@link getVideoPage}, for two
 * reasons. It selects only the columns a URL and a date are built from — the
 * full row carries the description and the lowercased `search_text` of every
 * one of ~3,000 videos, which is megabytes of text the sitemap never renders.
 * And it filters on `availability`: a video YouTube no longer serves is not
 * indexable, and listing it invites Google to crawl a page whose embed is dead.
 *
 * `updated_at` is the right `<lastmod>`: it moves when the row is seeded,
 * republished or edited, and — unlike the view-count resync, which writes only
 * the rows whose count actually changed — it does not move every week for every
 * video, which would tell Google the whole library is new every week.
 *
 * @returns One entry per indexable video, unsorted. `lastModified` is `null`
 *   on the JSON fallback, whose assets carry no per-row timestamp.
 */
export async function getVideoSitemapEntries(): Promise<VideoSitemapEntry[]> {
  const db = await tryGetDb();
  if (db && (await isTableSeeded(db))) {
    try {
      const rows = await db
        .select({
          videoId: videos.videoId,
          title: videos.title,
          publishedAt: videos.publishedAt,
          seasonYear: videos.seasonYear,
          style: videos.style,
          category: videos.category,
          tournament: videos.tournament,
          roundLevel: videos.roundLevel,
          affTeam: videos.affTeam,
          negTeam: videos.negTeam,
          arg1ac: videos.arg1ac,
          arg2nr: videos.arg2nr,
          updatedAt: videos.updatedAt,
        })
        .from(videos)
        .where(eq(videos.availability, "available"));
      return (rows as Array<Record<string, unknown>>).map((row) => ({
        path: videoRouteHref({
          videoId: String(row.videoId),
          title: String(row.title ?? ""),
          date: (row.publishedAt as string | null) ?? null,
          seasonYear: (row.seasonYear as number | null) ?? null,
          // The same style and tournament the watch page's tuple carries
          // (`videoRowToTuple`): a lecture's category as its canonical label,
          // and the tournament without its year. Built from the raw columns,
          // the path kept a year (`/ceda-2011/`) the page's own address drops,
          // so those sitemap URLs 404ed and showed in Search Console as
          // "Excluded by noindex".
          style:
            (row.style as VideoRouteParts["style"]) ??
            (row.category ? canonicalCategoryLabel(row.category as string) : null),
          tournament: stripTournamentYear((row.tournament as string | null) ?? null),
          roundLevel: (row.roundLevel as string | null) ?? null,
          affTeam: (row.affTeam as string | null) ?? null,
          negTeam: (row.negTeam as string | null) ?? null,
          arg1ac: (row.arg1ac as string | null) ?? null,
          arg2nr: (row.arg2nr as string | null) ?? null,
        }),
        lastModified: (row.updatedAt as Date | null) ?? null,
      }));
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      console.error("videos: SQL sitemap query failed, falling back to JSON", error);
      backendProbe = { ready: false, checkedAt: Date.now() };
    }
  }

  // The assets carry no `updated_at` and no availability, so every row is
  // offered and none claims a `<lastmod>`.
  return (await getVideoRowsFromJson()).map((row) => ({
    path: videoRouteHref(videoRowToTuple(row) as unknown as VideoType),
    lastModified: null,
  }));
}

/** One page of the video feed. */
export interface VideoPage {
  /** Videos in UI tuple form. */
  videos: VideoTuple[];
  /** Total number of videos matching the filters, ignoring pagination. */
  total: number;
  offset: number;
  limit: number;
  /** Whether another page exists after this one. */
  hasMore: boolean;
  /** Cursor for the next page when this page was served by keyset. */
  nextCursor?: string | null;
  /** Season/style dropdown counts, omitted unless requested. */
  facets?: VideoFacets;
  backend: VideoBackend;
}

/** Library-wide totals used by the quick-link cards. */
export interface VideoCounts {
  total: number;
  rounds: number;
  /** Videos from the lectures asset. */
  lectures: number;
  /** Videos with no numeric debate style — the "All Lectures" tab. */
  lecturesOnly: number;
  topPicks: number;
  /** Count per numeric debate style (1–10). */
  byStyle: Record<number, number>;
  /** Top picks published in the last two weeks. */
  newTopPicks: number;
  /** Per-style count of videos published in the last two weeks. */
  newByStyle: Record<number, number>;
}

/** Metadata payload backing the page chrome (counts, category cards, suggestions). */
export interface VideoMeta {
  counts: VideoCounts;
  lectureCategories: LectureCategoryFacet[];
  /** Popular keyword and tournament searches for the search autocomplete. */
  suggestions: VideoSuggestions;
  backend: VideoBackend;
}

/** How long a probe of the `videos` table stays cached, in milliseconds. */
const BACKEND_PROBE_TTL_MS = 60_000;

let backendProbe: { ready: boolean; checkedAt: number } | null = null;

/**
 * Resolves the drizzle handle, or `null` when no database is reachable.
 *
 * @returns The drizzle instance, or `null` in environments without a binding.
 */
async function tryGetDb() {
  try {
    // Schema columns and page indexes are applied by deploy migrations
    // (`0019_videos_page_indexes.sql`, schema bootstrap). A live PRAGMA /
    // sqlite_master on every video read showed up tens of thousands of times
    // a day in D1 insights and piled onto the 10-second overload window.
    return await getCorpusDBFromContext();
  } catch {
    return null;
  }
}

/**
 * Checks whether the `videos` table exists and holds rows, with a short TTL so
 * a seed run is picked up without a redeploy.
 *
 * @param db - Drizzle handle.
 * @returns `true` when the table can serve reads.
 */
async function probeTableSeeded(db: any): Promise<boolean> {
  const now = Date.now();
  if (backendProbe && now - backendProbe.checkedAt < BACKEND_PROBE_TTL_MS) {
    return backendProbe.ready;
  }
  let ready = false;
  try {
    // `COUNT(*) … LIMIT 1` still counts every row. One id is enough to know
    // the table is seeded, and D1 insights showed the count running tens of
    // thousands of times a day.
    const [row] = await db.select({ id: videos.videoId }).from(videos).limit(1);
    ready = Boolean(row?.id);
  } catch (error) {
    if (isD1Overloaded(error)) throw error;
    ready = false;
  }
  backendProbe = { ready, checkedAt: now };
  return ready;
}

/**
 * One seed probe per request. The watch page's `generateMetadata` and render
 * used to run `select video_id from videos limit 1` twice; under overload
 * both were refused and the page 500'd. Isolate TTL still covers later
 * requests. The probe stays because an empty local `videos` table still
 * falls back to the JSON assets.
 */
const probeSeededThisRequest = cache(async (_scope: "videos"): Promise<boolean> => {
  const db = await tryGetDb();
  if (!db) return false;
  return probeTableSeeded(db);
});

async function isTableSeeded(_db: any): Promise<boolean> {
  // Key the request memo on a string: `tryGetDb` builds a new drizzle handle
  // on every call, so caching on `db` itself would miss across
  // generateMetadata and render.
  return probeSeededThisRequest("videos");
}

/** Escapes `LIKE` wildcards so a literal `%` in a search term stays literal. */
function likePattern(token: string): string {
  return `%${token.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** A string as an SQL literal. Inlined rather than bound: D1 allows only 100 bound parameters. */
function literal(text: string): SQL {
  return sql.raw(`'${text.replace(/'/g, "''")}'`);
}

/**
 * `column` in the form competitor phrases are compared against — the SQL twin
 * of `normalizeCompetitorText`: lowercased, `&` spelled out, every break
 * character a space, double spaces squeezed.
 */
function competitorText(column: SQLWrapper): SQL {
  let expr = sql`replace(lower(coalesce(${column}, '')), '&', ' and ')`;
  for (const ch of COMPETITOR_BREAK_CHARS) {
    expr = sql`replace(${expr}, ${literal(ch)}, ' ')`;
  }
  return sql`replace(replace(${expr}, '  ', ' '), '  ', ' ')`;
}

/**
 * One phrase as whole words in `column`; see `phraseInText` for the
 * short-phrase rule. `competitorPhrases` only lets `[a-z0-9 ]` through, so the
 * phrase is safe to inline and holds no `LIKE` wildcard.
 */
function phraseCondition(column: SQLWrapper, phrase: string): SQL {
  const text = competitorText(column);
  if (phrase.length < 4) return sql`(ltrim(${text}) || ' ') LIKE ${literal(`${phrase} %`)}`;
  return sql`(' ' || ${text} || ' ') LIKE ${literal(`% ${phrase} %`)}`;
}

/**
 * Any phrase in the aff or neg team, or — when neither team is recorded — in
 * the title. The SQL twin of `competitorMatches`.
 */
function competitorCondition(phrases: string[]): SQL {
  const hasTeams = sql`(coalesce(${videos.affTeam}, '') <> '' OR coalesce(${videos.negTeam}, '') <> '')`;
  const inTeams = or(
    ...phrases.flatMap((p) => [phraseCondition(videos.affTeam, p), phraseCondition(videos.negTeam, p)]),
  )!;
  const inTitle = or(...phrases.map((p) => phraseCondition(videos.title, p)))!;
  return sql`(CASE WHEN ${hasTeams} THEN ${inTeams} ELSE ${inTitle} END)`;
}

/**
 * The SQL twin of `resolveDemoStyle` for an unstyled demo debate: the admin's
 * `demo_style` pick, else the format the title names (`DEMO_STYLE_PHRASES`,
 * first style with a phrase in the title wins). Compared against the same
 * normalized title as `phraseCondition`, so both backends agree on every row.
 */
function demoStyleSql(): SQL {
  const arms = DEMO_STYLE_PHRASES.map(({ style, phrases }) => {
    const hit = or(...phrases.map((phrase) => sql`demo_title.padded LIKE ${literal(`% ${phrase} %`)}`))!;
    return sql`WHEN ${hit} THEN ${sql.raw(String(style))}`;
  });
  // The normalized title is computed once, in a derived table, rather than
  // once per phrase: repeating it overflows SQLite's parser stack.
  return sql`(SELECT CASE ${sql.join(arms, sql` `)} END FROM (SELECT ' ' || ${competitorText(videos.title)} || ' ' AS padded) AS demo_title)`;
}

/**
 * The SQL twin of `isOpenPublicRow`: Super Debate's category, or an unstyled
 * Demo Debates lecture whose channel or title names UNT. The normalized text is
 * computed once in a derived table, as in `demoStyleSql`.
 */
function openPublicCondition(): SQL {
  const untHit = or(...UNT_PHRASES.map((phrase) => sql`unt_text.padded LIKE ${literal(`% ${phrase} %`)}`))!;
  const namesUnt = sql`EXISTS (SELECT 1 FROM (SELECT ' ' || ${competitorText(videos.channel)} || ' ' || ${competitorText(videos.title)} || ' ' AS padded) AS unt_text WHERE ${untHit})`;
  return or(
    eq(videos.categoryKey, SUPER_DEBATE_CATEGORY_KEY),
    and(isNull(videos.style), eq(videos.categoryKey, DEMO_CATEGORY_KEY), namesUnt),
  )!;
}

/** Whether a request is scoped to the demo-debate category. */
function isDemoScope(params: VideoQueryParams): boolean {
  return !!params.categoryKey && normalizeCategoryKey(params.categoryKey) === DEMO_CATEGORY_KEY;
}

/**
 * The style column a request filters and counts on: the `style` column, or,
 * inside the demo category, an unstyled demo's own format as well.
 */
function styleSql(params: VideoQueryParams): SQL {
  return isDemoScope(params) ? sql`coalesce(${videos.style}, ${videos.demoStyle}, ${demoStyleSql()})` : sql`${videos.style}`;
}

/**
 * Translates {@link VideoQueryParams} into SQL predicates.
 *
 * @param params - Query parameters.
 * @param options - Set `skipSearch`, `skipYear` or `skipStyle` to leave that
 *   dimension out, which is how facet counts ignore their own filter.
 * @returns The predicate list (possibly empty).
 */
function buildConditions(
  params: VideoQueryParams,
  options: { skipSearch?: boolean; skipYear?: boolean; skipStyle?: boolean } = {},
): SQL[] {
  const conditions: SQL[] = [];

  if (params.source && params.source !== "all") {
    conditions.push(eq(videos.source, params.source));
  }
  if (params.lecturesOnly) conditions.push(isNull(videos.style));
  if (params.topPicksOnly) conditions.push(eq(videos.isTopPick, true));
  // Old merged keys stay in stored rows, so a category matches all of them.
  // The WSD, ACC and Congress collections also take the rounds filed under
  // that style. Parli and Mock Trial stay split: rounds by style, lectures by
  // category_key.
  if (params.categoryKey) {
    const inCategory = isOpenPublicKey(params.categoryKey)
      ? openPublicCondition()
      : inArray(videos.categoryKey, categoryKeyAliases(params.categoryKey));
    const key = normalizeCategoryKey(params.categoryKey);
    const style = STYLE_FOR_CATEGORY_KEY[key];
    // Miscellaneous also lists the lectures nobody has sorted.
    const withExtras = key === MISCELLANEOUS_CATEGORY_KEY ? or(inCategory, unsortedLectureCondition())! : inCategory;
    conditions.push(style === undefined ? withExtras : or(withExtras, eq(videos.style, style))!);
  }
  if (params.tournament) {
    conditions.push(sql`${videos.tournament} LIKE ${likePattern(params.tournament)} ESCAPE '\\'`);
  }
  if (params.channel?.trim()) {
    conditions.push(sql`lower(${videos.channel}) = ${params.channel.trim().toLowerCase()}`);
  }
  if (params.styles && params.styles.length) {
    conditions.push(
      isDemoScope(params)
        ? sql`${styleSql(params)} IN (${sql.join(params.styles.map((style) => sql`${style}`), sql`, `)})`
        : inArray(videos.style, params.styles),
    );
  }
  if (params.excludeStyles && params.excludeStyles.length) {
    // Lectures (null style) stay; only drop rounds whose style is hidden.
    conditions.push(
      isDemoScope(params)
        ? sql`(${styleSql(params)} IS NULL OR ${styleSql(params)} NOT IN (${sql.join(params.excludeStyles.map((style) => sql`${style}`), sql`, `)}))`
        : sql`(${videos.style} IS NULL OR ${videos.style} NOT IN (${sql.join(params.excludeStyles.map((style) => sql`${style}`), sql`, `)}))`,
    );
  }
  // Own-page browsing keeps the category: exclude only on mixed feeds.
  // NULL category keys stay (rounds); `NOT IN` alone would drop them in SQL.
  if (!params.categoryKey && params.excludeCategories && params.excludeCategories.length) {
    const excludedKeys = [
      ...new Set(params.excludeCategories.flatMap((key) => categoryKeyAliases(key))),
    ];
    const keepNullOrOther = or(isNull(videos.categoryKey), notInArray(videos.categoryKey, excludedKeys))!;
    if (excludedKeys.includes(MISCELLANEOUS_CATEGORY_KEY)) {
      // Miscellaneous hide also drops unsorted lectures (null/unknown key).
      conditions.push(and(keepNullOrOther, sql`NOT (${unsortedLectureCondition()})`)!);
    } else {
      conditions.push(keepNullOrOther);
    }
  }
  const phrases = competitorPhrases(params.competitors);
  if (phrases.length) conditions.push(competitorCondition(phrases));
  if (!options.skipStyle && params.style != null) {
    conditions.push(
      isDemoScope(params) ? sql`${styleSql(params)} = ${params.style}` : eq(videos.style, params.style),
    );
  }
  if (!options.skipYear) {
    const season = parseSeasonFilter(params.year);
    if (season !== null) conditions.push(eq(videos.seasonYear, season));
  }
  if (params.ids && params.ids.length) {
    conditions.push(videoIdMembership(params.ids, false));
  }
  if (params.excludeIds && params.excludeIds.length) {
    conditions.push(videoIdMembership(params.excludeIds, true));
  }
  if (!options.skipSearch) {
    for (const token of searchTokens(params.q)) {
      conditions.push(sql`${searchableText} LIKE ${likePattern(token)} ESCAPE '\\'`);
    }
  }

  return conditions;
}

/**
 * Above this many ids a membership test is bound as one JSON parameter.
 * D1 allows 100 bound parameters per statement and `IN (...)` spends one per
 * id, so a watch history or favourites list past that failed the whole query.
 */
const MAX_BOUND_VIDEO_IDS = 50;

/** `videoId IN (ids)` / `NOT IN (ids)`, safe for lists longer than D1's bind limit. */
function videoIdMembership(ids: string[], negate: boolean): SQL {
  if (ids.length <= MAX_BOUND_VIDEO_IDS) {
    return negate ? notInArray(videos.videoId, ids) : inArray(videos.videoId, ids);
  }
  const list = sql`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;
  return negate ? sql`${videos.videoId} NOT IN ${list}` : sql`${videos.videoId} IN ${list}`;
}

/** Combines predicates into a single `WHERE` clause, or `undefined` for none. */
function whereClause(conditions: SQL[]): SQL | undefined {
  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

/**
 * What the search box matches: the stored search text plus the computed
 * title, which the seed doesn't know and so can't fold into `search_text`.
 */
const searchableText = sql`(${videos.searchText} || ' ' || lower(coalesce(${videos.computedTitle}, '')))`;

/** Row-to-tuple mapper shared by both backends. */
function toTuples(rows: VideoRow[]): VideoTuple[] {
  return rows.map(videoRowToTuple);
}

/**
 * Columns the feed tuple actually reads. `select()` pulled search_text,
 * availability, results_* and the other admin fields on every page — D1
 * insights showed those full-row reads as the second-highest rows_read query.
 */
const VIDEO_PAGE_COLUMNS = {
  videoId: videos.videoId,
  source: videos.source,
  title: videos.title,
  publishedAt: videos.publishedAt,
  publishedMs: videos.publishedMs,
  channel: videos.channel,
  viewCount: videos.viewCount,
  description: videos.description,
  style: videos.style,
  category: videos.category,
  categoryKey: videos.categoryKey,
  demoStyle: videos.demoStyle,
  tournament: videos.tournament,
  roundLevel: videos.roundLevel,
  affTeam: videos.affTeam,
  negTeam: videos.negTeam,
  computedTitle: videos.computedTitle,
  affWin: videos.affWin,
  judgeDecision: videos.judgeDecision,
  arg1ac: videos.arg1ac,
  arg2nr: videos.arg2nr,
  isTopPick: videos.isTopPick,
  speechDocsUrl: videos.speechDocsUrl,
  seasonYear: videos.seasonYear,
  stackKey: videos.stackKey,
  stackPosition: videos.stackPosition,
};

/** How long a filter's match count stays cached. */
const VIDEO_COUNT_TTL_MS = 60_000;
const videoCountCache = new Map<string, { at: number; total: number }>();

/** How long `/api/videos/meta` stays cached on this isolate. */
const VIDEO_META_TTL_MS = 5 * 60 * 1000;
const VIDEO_META_STALE_MS = 30 * 60 * 1000;
let videoMetaCache: { at: number; meta: VideoMeta } | null = null;

/**
 * Parses a keyset cursor `primary:videoId`.
 *
 * @returns The pair, or `null` when the cursor is missing or malformed.
 */
function parseVideoCursor(cursor: string | null | undefined): { primary: number; videoId: string } | null {
  if (!cursor) return null;
  const split = cursor.indexOf(":");
  if (split <= 0) return null;
  const primary = Number(cursor.slice(0, split));
  const videoId = cursor.slice(split + 1);
  if (!Number.isFinite(primary) || !videoId) return null;
  return { primary, videoId };
}

/** Cursor for the last row of a page, matching the active sort. */
function encodeVideoCursor(row: { publishedMs: number; viewCount: number; videoId: string }, sort: string | null | undefined): string {
  const primary = sort === "Views" ? row.viewCount : row.publishedMs;
  return `${primary}:${row.videoId}`;
}

/**
 * Keyset predicate for the next page.
 *
 * Recency is `published_ms DESC, video_id ASC`; views is `view_count DESC,
 * video_id ASC`. The next page is rows strictly after the cursor in that order.
 */
function videoCursorCondition(cursor: { primary: number; videoId: string }, sort: string | null | undefined): SQL {
  if (sort === "Views") {
    return or(
      sql`${videos.viewCount} < ${cursor.primary}`,
      and(eq(videos.viewCount, cursor.primary), sql`${videos.videoId} > ${cursor.videoId}`),
    ) as SQL;
  }
  return or(
    sql`${videos.publishedMs} < ${cursor.primary}`,
    and(eq(videos.publishedMs, cursor.primary), sql`${videos.videoId} > ${cursor.videoId}`),
  ) as SQL;
}

/** Cached `COUNT(*)` for one filter set. */
async function cachedVideoCount(db: any, key: string, where: SQL | undefined): Promise<number> {
  const hit = videoCountCache.get(key);
  if (hit && Date.now() - hit.at < VIDEO_COUNT_TTL_MS) return hit.total;
  const totals = await db.select({ value: count() }).from(videos).where(where);
  const total = totals[0]?.value ?? 0;
  videoCountCache.set(key, { at: Date.now(), total });
  return total;
}

/**
 * Match count for one feed page.
 *
 * The first page still needs a total for the grid header, cached for a minute
 * so scrolling does not recount the library. Later pages reuse that cache;
 * on a miss they report a lower bound from `hasMore` instead of another
 * `COUNT(*)` scan (D1 insights: tens of thousands of those counts a day).
 * That count runs under the page query's time budget, and one that misses it
 * answers the same lower bound rather than holding the page for the length
 * of D1's own deadline — the fetched rows stand either way.
 */
async function videoPageTotal(
  db: any,
  key: string,
  where: SQL | undefined,
  offset: number,
  rowCount: number,
  hasMore: boolean,
  firstPage: boolean,
): Promise<number> {
  const hit = videoCountCache.get(key);
  if (hit && Date.now() - hit.at < VIDEO_COUNT_TTL_MS) return hit.total;
  if (firstPage) {
    try {
      return await withD1Timeout(cachedVideoCount(db, key, where), 4000, "video count");
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      return offset + rowCount + (hasMore ? 1 : 0);
    }
  }
  return offset + rowCount + (hasMore ? 1 : 0);
}

/** Drops isolate caches between tests. */
export function resetVideoReadCaches(): void {
  videoCountCache.clear();
  videoMetaCache = null;
  backendProbe = null;
}

/**
 * Runs the facet queries against SQL.
 *
 * @param db - Drizzle handle.
 * @param params - Active query parameters.
 * @returns Season and style counts.
 */
async function facetsFromSql(db: any, params: VideoQueryParams): Promise<VideoFacets> {
  const yearConditions = buildConditions(params, { skipSearch: true, skipYear: true });
  const styleConditions = buildConditions(params, { skipSearch: true, skipStyle: true });

  // Sequential: two COUNT/GROUP BY scans in parallel double the load on a
  // database that is already near its 10-second budget.
  const yearRows = await db
    .select({ season: videos.seasonYear, value: count() })
    .from(videos)
    .where(whereClause(yearConditions))
    .groupBy(videos.seasonYear);
  const styleRows = await db
    .select({ style: styleSql(params).as("style"), value: count() })
    .from(videos)
    .where(whereClause(styleConditions))
    .groupBy(styleSql(params));

  const yearCounts: Record<string, number> = {};
  for (const row of yearRows) {
    yearCounts[row.season === 0 ? "legacy" : String(row.season)] = row.value;
  }

  const styleCounts: Record<number, number> = {};
  for (const row of styleRows) {
    if (row.style == null) continue;
    styleCounts[row.style] = row.value;
  }

  return { yearCounts, styleCounts };
}

/**
 * Fetches one page of videos.
 *
 * @param params - Filters, sort and pagination; see {@link VideoQueryParams}.
 * @param includeFacets - Whether to also compute the dropdown counts.
 * @returns One page plus the total match count. See {@link VideoPage}.
 */
export async function getVideoPage(
  params: VideoQueryParams,
  includeFacets = false,
): Promise<VideoPage> {
  const limit = clampPageSize(params.limit);
  const offset = Math.max(0, params.offset ?? 0);
  const cursor = parseVideoCursor(params.cursor);

  const db = await tryGetDb();
  if (db && (await isTableSeeded(db))) {
    try {
      const conditions = buildConditions(params);
      if (cursor) conditions.push(videoCursorCondition(cursor, params.sort));
      const where = whereClause(conditions);
      const orderBy =
        params.sort === "Views"
          ? [desc(videos.viewCount), asc(videos.videoId)]
          : [desc(videos.publishedMs), asc(videos.videoId)];

      // Fetch one extra row so `hasMore` does not need a COUNT. Offset stays
      // for older clients; a cursor skips the OFFSET scan.
      // Timeout only: an overloaded D1 refused the statement, and sending it
      // again adds to the 10-second compute window.
      const fetched = (await withD1Timeout(
        db
          .select(VIDEO_PAGE_COLUMNS)
          .from(videos)
          .where(where)
          .orderBy(...orderBy)
          .limit(limit + 1)
          .offset(cursor ? 0 : offset),
        4000,
        "video page",
      )) as VideoRow[];
      const hasMore = fetched.length > limit;
      const rows = hasMore ? fetched.slice(0, limit) : fetched;
      const countKey = JSON.stringify({ ...params, limit: undefined, offset: undefined, cursor: undefined });
      const total = await videoPageTotal(
        db,
        countKey,
        whereClause(buildConditions(params)),
        offset,
        rows.length,
        hasMore,
        !cursor && offset === 0,
      );
      const facets = includeFacets ? await facetsFromSql(db, params) : undefined;
      const last = rows[rows.length - 1] as { publishedMs: number; viewCount: number; videoId: string } | undefined;
      return {
        videos: toTuples(rows as VideoRow[]),
        total,
        offset,
        limit,
        hasMore,
        nextCursor: hasMore && last ? encodeVideoCursor(last, params.sort) : null,
        facets,
        backend: "sql",
      };
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      console.error("videos: SQL page query failed, falling back to JSON", error);
      backendProbe = { ready: false, checkedAt: Date.now() };
    }
  }

  const allRows = await getVideoRowsFromJson();
  const { rows, total } = queryVideoRows(allRows, { ...params, limit, offset });
  return {
    videos: toTuples(rows),
    total,
    offset,
    limit,
    hasMore: offset + rows.length < total,
    nextCursor: null,
    facets: includeFacets ? computeVideoFacets(allRows, params) : undefined,
    backend: "json",
  };
}

/**
 * Computes popular-search suggestions from SQL: one grouped query for the
 * tournament names in the library, and a single scan that counts every
 * candidate keyword at once.
 *
 * @param db - Drizzle handle.
 * @returns See {@link VideoSuggestions}.
 */
async function suggestionsFromSql(db: any, params: VideoQueryParams = {}): Promise<VideoSuggestions> {
  const keywordSelect: Record<string, SQL<number>> = {};
  const scopeConditions = buildConditions(params, { skipSearch: true });
  SUGGESTED_KEYWORDS.forEach((keyword, index) => {
    // Same all-tokens-must-match rule the search box applies, so a suggestion's
    // count is exactly what selecting it returns.
    const conditions = searchTokens(keyword).map(
      (token) => sql`${searchableText} LIKE ${likePattern(token)} ESCAPE '\\'`,
    );
    const matches = conditions.length > 1 ? and(...conditions)! : conditions[0];
    const scopedMatches = scopeConditions.length > 0 ? and(...scopeConditions, matches)! : matches;
    keywordSelect[`k${index}`] = sql<number>`sum(case when ${scopedMatches} then 1 else 0 end)`;
  });

  const scope = whereClause(scopeConditions);

  const tournamentRows = await db
    .select({ tournament: videos.tournament, value: count() })
    .from(videos)
    .where(whereClause([...(scope ? [scope] : []), isNotNull(videos.tournament)]))
    .groupBy(videos.tournament);
  const keywordRows = await db.select(keywordSelect).from(videos);

  const keywordCounts: Record<string, number> = {};
  SUGGESTED_KEYWORDS.forEach((keyword, index) => {
    keywordCounts[keyword] = Number(keywordRows?.[0]?.[`k${index}`] ?? 0);
  });

  return {
    keywords: rankKeywordSuggestions(keywordCounts),
    tournaments: rankTournamentSuggestions(
      (tournamentRows as Array<{ tournament: string | null; value: number }>).map((row) => ({
        tournament: row.tournament,
        count: row.value,
      })),
    ),
  };
}

/**
 * Gets popular searches for a particular video-library category. Search text
 * is intentionally ignored: suggestions describe the category, not a narrowing
 * query the user has already typed.
 */
export async function getVideoSuggestions(params: VideoQueryParams = {}): Promise<VideoSuggestions> {
  const scopedParams = { ...params, q: null };
  const db = await tryGetDb();
  if (db && (await isTableSeeded(db))) {
    try {
      return await suggestionsFromSql(db, scopedParams);
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      console.error("videos: SQL suggestions query failed, falling back to JSON", error);
      backendProbe = { ready: false, checkedAt: Date.now() };
    }
  }

  return computeVideoSuggestions(filterVideoRows(await getVideoRowsFromJson(), scopedParams));
}

/**
 * Fetches the library-wide counts and lecture-category cards.
 *
 * @returns See {@link VideoMeta}.
 */
export async function getVideoMeta(): Promise<VideoMeta> {
  if (videoMetaCache && Date.now() - videoMetaCache.at < VIDEO_META_TTL_MS) {
    return videoMetaCache.meta;
  }
  try {
    const meta = await loadVideoMeta();
    if (meta.backend === "sql") videoMetaCache = { at: Date.now(), meta };
    return meta;
  } catch (error) {
    if (
      isD1Overloaded(error) &&
      videoMetaCache &&
      Date.now() - videoMetaCache.at < VIDEO_META_STALE_MS
    ) {
      return videoMetaCache.meta;
    }
    throw error;
  }
}

async function loadVideoMeta(): Promise<VideoMeta> {
  const db = await tryGetDb();
  const nowMs = Date.now();
  const newCutoffMs = nowMs - NEW_VIDEO_WINDOW_MS;
  /** Videos published in the last two weeks, for the yellow category badges. */
  const newCountSql = sql<number>`coalesce(sum(case when ${videos.publishedMs} >= ${newCutoffMs} then 1 else 0 end), 0)`;
  if (db && (await isTableSeeded(db))) {
    try {
      // Sequential: nine COUNT/GROUP BY scans at once is how `/api/videos/meta`
      // used to pile onto an already busy primary.
      const [totalRow] = await db.select({ value: count() }).from(videos);
      const sourceRows = await db.select({ source: videos.source, value: count() }).from(videos).groupBy(videos.source);
      const styleRows = await db
        .select({ style: videos.style, value: count(), newValue: newCountSql })
        .from(videos)
        .groupBy(videos.style);
      const [lecturesOnlyRow] = await db.select({ value: count() }).from(videos).where(isNull(videos.style));
      const [topPicksRow] = await db
        .select({ value: count(), newValue: newCountSql })
        .from(videos)
        .where(eq(videos.isTopPick, true));
      const categoryRows = await db
        .select({
          key: videos.categoryKey,
          label: videos.category,
          value: count(),
          newValue: newCountSql,
          maxViews: sql<number>`max(${videos.viewCount})`,
        })
        .from(videos)
        // Rounds count too when they carry a category (ACC tournament
        // rounds, Congress rounds), matching what `/videos/<category>`
        // lists.
        .where(isNotNull(videos.categoryKey))
        .groupBy(videos.categoryKey, videos.category);
      const [unsortedRow] = await db
        .select({
          value: count(),
          newValue: newCountSql,
          maxViews: sql<number>`max(${videos.viewCount})`,
        })
        .from(videos)
        .where(unsortedLectureCondition());
      const [openPublicRow] = await db
        .select({
          value: count(),
          newValue: newCountSql,
          maxViews: sql<number>`max(${videos.viewCount})`,
        })
        .from(videos)
        .where(openPublicCondition());
      const suggestions = await suggestionsFromSql(db);

      const byStyle: Record<number, number> = {};
      const newByStyle: Record<number, number> = {};
      for (const row of styleRows) {
        if (row.style == null) continue;
        byStyle[row.style] = row.value;
        const recent = Number(row.newValue) || 0;
        if (recent > 0) newByStyle[row.style] = recent;
      }

      const bySource: Record<string, number> = {};
      for (const row of sourceRows) bySource[row.source] = row.value;

      // Rows stored under a merged category (e.g. "Topic Analysis") fold into
      // the category that replaced it, so it shows as one card.
      const byKey = new Map<string, LectureCategoryFacet>();
      // Lectures with no category or an unknown one count as Miscellaneous,
      // whatever label they carry, so their own label gets no card.
      const unsortedCount = unsortedRow?.value ?? 0;
      const unsortedNew = Number(unsortedRow?.newValue) || 0;
      const knownKeys = new Set<string>(KNOWN_LECTURE_CATEGORY_KEYS);
      for (const row of categoryRows as any[]) {
        if (!row.key || !row.label || row.label === "Awards") continue;
        if (!knownKeys.has(normalizeCategoryKey(row.key as string))) continue;
        const key = normalizeCategoryKey(row.key as string);
        const count = row.value as number;
        const newCount = Number(row.newValue) || 0;
        const maxViews = (row.maxViews as number) ?? 0;
        const existing = byKey.get(key);
        if (existing) {
          existing.count += count;
          existing.newCount += newCount;
          existing.maxViews = Math.max(existing.maxViews, maxViews);
        } else {
          byKey.set(key, {
            key,
            label: canonicalCategoryLabel(row.label as string),
            count,
            newCount,
            maxViews,
          });
        }
      }
      if (unsortedCount > 0) {
        const misc = byKey.get(MISCELLANEOUS_CATEGORY_KEY);
        const maxViews = (unsortedRow?.maxViews as number) ?? 0;
        if (misc) {
          misc.count += unsortedCount;
          misc.newCount += unsortedNew;
          misc.maxViews = Math.max(misc.maxViews, maxViews);
        } else {
          byKey.set(MISCELLANEOUS_CATEGORY_KEY, {
            key: MISCELLANEOUS_CATEGORY_KEY,
            label: MISCELLANEOUS_CATEGORY,
            count: unsortedCount,
            newCount: unsortedNew,
            maxViews,
          });
        }
      }
      // Open Public is a view over Open Super Debates and the UNT demos, so it
      // counts rows the cards above already counted.
      if ((openPublicRow?.value ?? 0) > 0) {
        byKey.set(OPEN_PUBLIC_CATEGORY_KEY, {
          key: OPEN_PUBLIC_CATEGORY_KEY,
          label: OPEN_PUBLIC_CATEGORY_LABEL,
          count: openPublicRow.value,
          newCount: Number(openPublicRow.newValue) || 0,
          maxViews: (openPublicRow.maxViews as number) ?? 0,
        });
      }
      const lectureCategories: LectureCategoryFacet[] = [...byKey.values()].sort(
        (a, b) => b.maxViews - a.maxViews,
      );

      return {
        counts: {
          total: totalRow?.value ?? 0,
          rounds: bySource.round ?? 0,
          lectures: bySource.lecture ?? 0,
          lecturesOnly: lecturesOnlyRow?.value ?? 0,
          topPicks: topPicksRow?.value ?? 0,
          byStyle,
          newTopPicks: Number(topPicksRow?.newValue) || 0,
          newByStyle,
        },
        lectureCategories,
        suggestions,
        backend: "sql",
      };
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      console.error("videos: SQL meta query failed, falling back to JSON", error);
      backendProbe = { ready: false, checkedAt: Date.now() };
    }
  }

  const allRows = await getVideoRowsFromJson();
  const byStyle: Record<number, number> = {};
  const newByStyle: Record<number, number> = {};
  let newTopPicks = 0;
  for (const row of allRows) {
    if (row.style != null) {
      byStyle[row.style] = (byStyle[row.style] ?? 0) + 1;
      if (isRecentlyPublished(row.publishedMs, nowMs)) {
        newByStyle[row.style] = (newByStyle[row.style] ?? 0) + 1;
      }
    }
    if (row.isTopPick && isRecentlyPublished(row.publishedMs, nowMs)) newTopPicks += 1;
  }

  return {
    counts: {
      total: allRows.length,
      rounds: allRows.filter((r) => r.source === "round").length,
      lectures: allRows.filter((r) => r.source === "lecture").length,
      lecturesOnly: filterVideoRows(allRows, { lecturesOnly: true }).length,
      topPicks: allRows.filter((r) => r.isTopPick).length,
      byStyle,
      newTopPicks,
      newByStyle,
    },
    lectureCategories: computeLectureCategories(allRows, nowMs),
    suggestions: computeVideoSuggestions(allRows),
    backend: "json",
  };
}

/**
 * Builds the whole-library index the client caches in `localStorage`, or the
 * slice of it that changed since the client last asked.
 *
 * The delta is the point of the `since` cursor: the library is thousands of
 * rows and a megabyte of JSON, and on almost every page load the honest
 * answer to "what changed?" is "nothing". Only the SQL backend can answer it
 * — the JSON assets carry no per-row timestamp — so the JSON fallback returns
 * the whole library with `partial: false`, and the client replaces its cache
 * rather than merging a delta that was never computed.
 *
 * Deletions are not tracked row by row. `total` is the library's true size,
 * so a client whose merged cache is larger (or smaller) than that knows it
 * has drifted and refetches in full. That costs one extra request on the rare
 * page load after a video is pulled, and saves a tombstone table.
 *
 * What moves `updated_at`, and so what a delta carries: the seed's upsert
 * (which stamps every row it writes, so a re-seed makes the next delta the
 * whole library — correct, just not minimal), a view-count resync, and the
 * admin library's edits. The weekly availability pass deliberately does not
 * stamp it: availability is not part of the tuple the grid renders, and
 * stamping it would rewrite every row's timestamp once a week for a field no
 * client reads.
 *
 * @param since - Epoch ms cursor from the client's last sync, or `null` for
 *   a first, whole-library fetch.
 * @returns See {@link VideoIndexResponse}.
 */
export async function getVideoIndex(since: number | null): Promise<VideoIndexResponse> {
  // The cursor the client stores is generated here, before the read, so a row
  // written *during* the read is picked up next time rather than skipped.
  const syncedAt = Date.now();

  const db = await tryGetDb();
  if (db && (await isTableSeeded(db))) {
    try {
      const changedOnly = since !== null && Number.isFinite(since) && since > 0;
      const rows = changedOnly
        ? await db
            .select()
            .from(videos)
            // `updated_at` is a second-resolution timestamp column, so the
            // cursor is floored to whole seconds; a row written in the same
            // second as the last sync comes back once more rather than
            // being missed.
            .where(gt(videos.updatedAt, new Date(Math.floor(since / 1000) * 1000)))
        : await db.select().from(videos);
      // A full fetch already has every row; a delta still needs the library
      // size so the client can detect drift, cached with the other counts.
      const total = changedOnly
        ? await cachedVideoCount(db, "library", undefined)
        : rows.length;

      return {
        version: VIDEO_INDEX_FORMAT_VERSION,
        rows: (rows as VideoRow[]).map(videoRowToIndexTuple),
        partial: changedOnly,
        total,
        syncedAt,
        backend: "sql",
      };
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      console.error("videos: SQL index query failed, falling back to JSON", error);
      backendProbe = { ready: false, checkedAt: Date.now() };
    }
  }

  const allRows = await getVideoRowsFromJson();
  return {
    version: VIDEO_INDEX_FORMAT_VERSION,
    rows: allRows.map(videoRowToIndexTuple),
    partial: false,
    total: allRows.length,
    syncedAt,
    backend: "json",
  };
}

/** Members of one stacked playlist, in display order. */
export interface VideoStackPage {
  /** Stack members keyed by `stack_key`; a key with no members is omitted. */
  stacks: Record<string, VideoTuple[]>;
  backend: VideoBackend;
}

/** How many stack keys one request may resolve. */
export const MAX_STACK_KEYS = 120;

/**
 * Fetches the full membership of the given stacked playlists.
 *
 * The feed itself only carries the stack key on each row it happens to
 * return, so the companion video is usually missing from the page (a round
 * and its analysis rarely sort next to each other, and the analysis is often
 * filtered out entirely). This resolves the keys on screen to their whole
 * stacks, which is what lets one card flip between them.
 *
 * @param keys - Stack keys, as read off the loaded rows.
 * @returns Members per key, ordered by `stack_position`. See {@link VideoStackPage}.
 */
export async function getVideoStacks(keys: string[]): Promise<VideoStackPage> {
  const wanted = [...new Set(keys.filter(Boolean))].slice(0, MAX_STACK_KEYS);
  if (wanted.length === 0) return { stacks: {}, backend: "sql" };

  const collect = (rows: VideoRow[]): Record<string, VideoTuple[]> => {
    const byKey: Record<string, VideoTuple[]> = {};
    const ordered = [...rows].sort((a, b) => a.stackPosition - b.stackPosition);
    for (const row of ordered) {
      if (!row.stackKey) continue;
      (byKey[row.stackKey] ??= []).push(videoRowToTuple(row));
    }
    // A key whose stack lost a member upstream is no longer a stack; dropping
    // it here keeps the grid from rendering flip arrows over a single video.
    for (const [key, members] of Object.entries(byKey)) {
      if (members.length < 2) delete byKey[key];
    }
    return byKey;
  };

  const db = await tryGetDb();
  if (db && (await isTableSeeded(db))) {
    try {
      const rows = await db.select().from(videos).where(inArray(videos.stackKey, wanted));
      return { stacks: collect(rows as VideoRow[]), backend: "sql" };
    } catch (error) {
      if (isD1Overloaded(error)) throw error;
      console.error("videos: SQL stack query failed, falling back to JSON", error);
      backendProbe = { ready: false, checkedAt: Date.now() };
    }
  }

  const allRows = await getVideoRowsFromJson();
  const wantedSet = new Set(wanted);
  return {
    stacks: collect(allRows.filter((row) => row.stackKey && wantedSet.has(row.stackKey))),
    backend: "json",
  };
}

/** Index of the fields the watch page reads out of a {@link VideoTuple}. */
const TUPLE = { videoId: 0, title: 1, style: 6, tournament: 7 } as const;

/**
 * Fetches a single video by its YouTube id.
 *
 * @param videoId - YouTube video id.
 * @returns The video in UI tuple form, or `null` when the library has no such
 *   video.
 */
export async function getVideoById(videoId: string): Promise<VideoTuple | null> {
  const page = await getVideoPage({ source: "all", ids: [videoId], limit: 1, offset: 0 });
  return page.videos[0] ?? null;
}

/** A YouTube video id: 11 characters of `[A-Za-z0-9_-]`. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Fetches a single video by its old watch-page slug, `/videos/watch/<slug>`.
 *
 * Two generations of that slug are out in the world: `<title-slug>-<videoId>`
 * (the id appended), and the bare `<title-slug>`. The id, when present, is
 * the exact key. Otherwise the slug's longest words are searched for — the
 * library's search text holds the title, and the title's words are all in
 * the slug — and a candidate matches when its title slugifies to the slug.
 *
 * @param slug - The watch-page slug from the URL.
 * @returns The video in UI tuple form, or `null` when nothing matches.
 */
export async function getVideoBySlug(slug: string): Promise<VideoTuple | null> {
  const clean = slug.trim().replace(/\/+$/, "");
  if (!clean) return null;

  // The id is the last 11 characters, after the dash that joined it on. An
  // id may itself hold dashes, so it cannot be found by splitting on them.
  const idCandidate = clean.slice(-11);
  if (clean.length > 12 && clean[clean.length - 12] === "-" && YOUTUBE_ID.test(idCandidate)) {
    const byId = await getVideoById(idCandidate);
    if (byId) return byId;
  }
  if (YOUTUBE_ID.test(clean)) {
    const byId = await getVideoById(clean);
    if (byId) return byId;
  }

  const target = clean.toLowerCase();
  const words = target.split("-").filter(Boolean);
  // Longer words first narrow the search the most; a handful is plenty.
  const query = [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 6).join(" ");
  const page = await getVideoPage({ source: "all", q: query, limit: MAX_VIDEO_PAGE_SIZE, offset: 0 });
  return (
    page.videos.find((v) => {
      const titleSlug = slugifyVideoTitle(v[1] as string);
      // The id-carrying slug clipped the title, so its title part is a prefix.
      return titleSlug === target || (titleSlug.length > 0 && target.startsWith(`${titleSlug}-`));
    }) ?? null
  );
}

/** Most pages of one season a route lookup reads before giving up. */
const MAX_ROUTE_LOOKUP_PAGES = 50;

/** Most segments a video's own path has: season, format, tournament, round, teams, variant. */
const MAX_VIDEO_SEGMENTS = 6;

/** Most segments a route has: a video's path, then a speech and its view. */
const MAX_ROUTE_SEGMENTS = MAX_VIDEO_SEGMENTS + 2;

/**
 * Fetches a single video by the segments of its path under `/videos`.
 *
 * Accepts the canonical path — `<season>/<format>/<tournament>/<round>/<teams>`
 * for a round, with a `<variant>` segment for its analysis or a part,
 * `<season>/<event>/<matchup>` otherwise — the same paths from before the
 * format segment, both older round paths (the three-segment one, and the
 * four-segment one whose teams carried `vs` and the variant) and the untitled
 * three-segment path of a video with no team (`26-27/policy/finals`), and any
 * of those with the season spelled as a bare year (`2027/…`), so the caller
 * can redirect a stale one. The segments are slugs, which the library's
 * search text does not hold, so candidates are read by season and each one's
 * path is rebuilt and compared; failing that, by the words of the last
 * segment (a round whose path came from its title), and last by the whole
 * library.
 *
 * @param segments - The path segments after `/videos`, in order.
 * @returns The video in UI tuple form, or `null` when no video's current or
 *   legacy path matches.
 */
export async function getVideoByRouteSegments(segments: string[]): Promise<VideoTuple | null> {
  return (await resolveVideoRoute(segments))?.video ?? null;
}

/** Request-memoized lookup: metadata and render share one scan. */
const resolveVideoRouteCached = cache(async (joined: string): Promise<VideoRouteMatch | null> =>
  resolveVideoRouteUncached(joined.split("\0")),
);

/** A video found by its path, and the segments after its address. */
export interface VideoRouteMatch {
  video: VideoTuple;
  /**
   * The segments after the video's own path — the open speech and its view
   * (`["2ar", "outcomes"]`), or `[]`. See `parseSpeechRouteSuffix`.
   */
  suffix: string[];
}

/**
 * Like {@link getVideoByRouteSegments}, but also accepts a speech and view
 * after the video's path (`…/<teams>/2ar/outcomes`, `…/<teams>/outcomes`) and
 * returns them apart.
 *
 * The longest reading wins: a path that is itself some video's address is
 * that video, never another one's with a speech after it. Only the segments
 * `parseSpeechRouteSuffix` accepts are tried as a suffix.
 */
export async function resolveVideoRoute(segments: string[]): Promise<VideoRouteMatch | null> {
  return resolveVideoRouteCached(segments.join("\0"));
}

async function resolveVideoRouteUncached(segments: string[]): Promise<VideoRouteMatch | null> {
  const clean = segments.map((segment) => decodeSegment(segment).toLowerCase()).filter(Boolean);
  if (clean.length < 3 || clean.length > MAX_ROUTE_SEGMENTS) return null;
  // Every way to split the path into a video's address and a speech suffix,
  // the whole path first.
  const readings = [0, 1, 2]
    .filter((count) => clean.length - count >= 3 && clean.length - count <= MAX_VIDEO_SEGMENTS)
    .filter((count) => count === 0 || parseSpeechRouteSuffix(clean.slice(-count)) !== null)
    .map((count) => {
      const own = clean.slice(0, clean.length - count);
      // Prelims were spelled `round-3` before `r3`; such a path is also
      // compared as its shortened form, so the old link still redirects.
      return {
        target: `/videos/${own.join("/")}`,
        shortened: `/videos/${own.map(shortRoundSegment).join("/")}`,
        count,
      };
    });
  if (readings.length === 0) return null;
  const [season] = clean;
  // Paths from before seasons read `26-27` spelled them as a bare `2027`, so
  // such a path is compared against every path rebuilt with that spelling.
  const spelling = /^\d{4}$/.test(season) ? "year" : "season";
  const builders: Array<(v: VideoType) => string | null> = [
    // A round's `/videos/…` address, which the short `/<topic code>/…` one
    // reads as: the page turns that into these segments (`videos/code`).
    (v) => videoLibraryRouteHref(v, spelling),
    // From before the format segment.
    (v) => videoLibraryRouteHref(v, spelling, false),
    (v) => previousVideoRouteHref(v, spelling),
    (v) => legacyVideoRouteHref(v, spelling),
    // A partial path from before titles were added, which several videos may
    // share: the first one found keeps the video the link always opened.
    (v) => untitledVideoRouteHref(v, spelling),
  ];
  // The longest reading first; within one, a video whose current path this is
  // wins over one whose old path it was. A speech suffix only ever followed a
  // current path, so only that is tried under one — an old round path plus
  // `/analysis` would otherwise take the analysis lecture's own address.
  const matches = (videos: VideoTuple[]): VideoRouteMatch | null => {
    for (const { target, shortened, count } of readings) {
      for (const build of count ? builders.slice(0, 1) : builders) {
        const video = videos.find((v) => {
          const href = build(v as unknown as VideoType);
          return href === target || href === shortened;
        });
        if (video) return { video, suffix: count ? clean.slice(-count) : [] };
      }
    }
    return null;
  };

  // A season segment names the year its season ends, or is `archive` for a
  // video with no usable date, which a season filter cannot express.
  const seasonEnd = parseSeasonSegment(season);
  const year = seasonEnd === null ? null : String(seasonEnd);

  /** Reads pages of one filter until a match or the end. Keyset, not OFFSET. */
  const scan = async (params: { year?: string | null; q?: string | null }) => {
    let cursor: string | undefined;
    for (let pageIndex = 0; pageIndex < MAX_ROUTE_LOOKUP_PAGES; pageIndex++) {
      const page = await getVideoPage({
        source: "all",
        ...params,
        limit: MAX_VIDEO_PAGE_SIZE,
        offset: 0,
        cursor,
      });
      const found = matches(page.videos);
      if (found) return found;
      if (!page.hasMore || !page.nextCursor) break;
      cursor = page.nextCursor;
    }
    return null;
  };

  if (year) {
    const found = await scan({ year });
    if (found) return found;
  }

  // A round whose path was read from its title carries the title's year,
  // which need not be the season it is stored under. Its team names are in
  // the title, though, and so in the search text; the whole library is the
  // last resort, for a suffix word the title does not hold.
  // The teams and any variant after them are the words that name the video:
  // read from the shortest reading (no speech words), less any format.
  const shortest = readings[readings.length - 1];
  const named = clean.slice(0, clean.length - shortest.count);
  const unformatted = parseFormatSegment(named[1]) !== null ? [named[0], ...named.slice(2)] : named;
  const words = unformatted
    .slice(unformatted.length > 3 ? 3 : -1)
    .join("-")
    .split("-")
    .filter((word) => word && word !== "vs");
  const query = [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 4).join(" ");
  return (query ? await scan({ q: query }) : null) ?? (await scan({}));
}

/** URL-decodes one path segment, leaving a malformed escape as it came. */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return segment.trim();
  }
}

/**
 * Options for {@link getRelatedVideosPage}.
 *
 * `limit` alone (the older call shape) still works through
 * {@link getRelatedVideos}: the first page of related videos, as plain
 * tuples. Prefer this form when the watch page needs categories or another
 * page for infinite scroll.
 */
export type RelatedVideosOptions = {
  /** How many related videos to return in this page. */
  limit?: number;
  /** How many related videos to skip — the client's already-loaded count. */
  offset?: number;
  /**
   * Restrict to one relatedness pass. Omit (or pass `null`) for the merged
   * walk the watch page uses under "All".
   */
  category?: RelatedVideoCategoryKey | null;
};

/**
 * Fetches one page of the videos shown under a video on its watch page.
 *
 * Relatedness is ordered by how specific it is: the rest of the same
 * tournament first (the other rounds of a bracket are what a viewer usually
 * wants next), then the same lecture category or debate format, then the
 * most recent videos in the library — each pass topping up the list until the
 * page is full. Each entry is tagged with the pass that claimed it, so the
 * watch page can label and filter the list; paging walks the same order so
 * scrolling keeps finding more related videos rather than a fixed short set.
 *
 * @param video - The video being watched, as a tuple.
 * @param options - Page size, offset, and optional category filter.
 */
export async function getRelatedVideosPage(
  video: VideoTuple,
  options: RelatedVideosOptions = {},
): Promise<RelatedVideosPage> {
  const limit = clampPageSize(options.limit ?? RELATED_VIDEO_PAGE_SIZE);
  const offset = Math.max(0, options.offset ?? 0);
  const categoryFilter = options.category ?? null;
  const videoId = video[TUPLE.videoId] as string;
  const allPasses = relatedPassesForVideo(video as VideoType);
  const categories = allPasses.map(({ key, label }) => ({ key, label }));
  const passes = categoryFilter
    ? allPasses.filter((pass) => pass.key === categoryFilter)
    : allPasses;

  const seen = new Set<string>([videoId]);
  const entries: RelatedVideoEntry[] = [];
  let skipped = 0;
  let hasMore = false;
  // Fetch in chunks so a large offset does not ask one pass for thousands of
  // rows at once; duplicates across passes are common and inflate the ask.
  const chunk = Math.min(MAX_VIDEO_PAGE_SIZE, Math.max(limit + 1, 24));

  for (const pass of passes) {
    let passCursor: string | undefined;
    let passHasMore = true;
    while (passHasMore) {
      const page = await getVideoPage({
        ...pass.params,
        limit: chunk,
        offset: 0,
        cursor: passCursor,
      });
      passHasMore = page.hasMore && page.videos.length > 0;
      passCursor = page.nextCursor ?? undefined;

      for (const candidate of page.videos) {
        const id = candidate[TUPLE.videoId] as string;
        if (seen.has(id)) continue;
        seen.add(id);
        if (skipped < offset) {
          skipped += 1;
          continue;
        }
        if (entries.length < limit) {
          entries.push({
            video: candidate as VideoType,
            category: pass.key,
          });
          continue;
        }
        // One surplus unique video past this page means the client can ask again.
        // Keep scanning after an exact fill — otherwise a chunk that ends on the
        // limit reports hasMore=false while later passes still have videos.
        hasMore = true;
        break;
      }
      if (hasMore || page.videos.length === 0) break;
    }
    if (hasMore) break;
  }

  return {
    videos: entries,
    categories,
    hasMore,
    offset,
    limit,
  };
}

/**
 * Fetches the videos shown under a video on its watch page.
 *
 * Compatibility wrapper around {@link getRelatedVideosPage} for callers that
 * only need the first page of tuples (no category tags). Prefer the page
 * form when the UI needs filters or infinite scroll.
 *
 * @param video - The video being watched, as a tuple.
 * @param limit - How many related videos to return at most.
 * @returns Related videos in UI tuple form, never including `video` itself.
 */
export async function getRelatedVideos(
  video: VideoTuple,
  limit = RELATED_VIDEO_PAGE_SIZE,
): Promise<VideoTuple[]> {
  const page = await getRelatedVideosPage(video, { limit, offset: 0 });
  return page.videos.map((entry) => entry.video as VideoTuple);
}
