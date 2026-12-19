import { NextResponse, type NextRequest } from "next/server";
import { getVideoPage } from "@/lib/videos/video-repository";
import type { VideoQueryParams } from "@debate-ai/videos/src/data/video-query";
import { isD1Overloaded } from "@/lib/database/errors";
import { busyResponse } from "@/lib/api/route-errors";
import { readEdgeJson, writeEdgeJson } from "@/lib/api/edge-json-cache";

/**
 * Paginated video feed.
 *
 * Replaces the previous endpoint, which shipped every round and lecture as one
 * ~1.1 MB JSON blob on first paint. Videos now live in the `videos` SQL table
 * (Cloudflare D1 in production, local SQLite in development) and are served a
 * page at a time as the grid is scrolled, with filtering, search and sorting
 * pushed down into SQL. `/api/videos/meta` carries the small, page-level
 * metadata that used to ride along in the same response.
 *
 * Query parameters:
 * - `source` — `round`, `lecture` or `all` (default)
 * - `lecturesOnly` — `1` keeps only videos without a numeric debate style
 * - `topPicks` — `1` keeps only top picks
 * - `category` — lecture category slug (e.g. `demo_debates`)
 * - `style` — numeric debate style, 1–4
 * - `year` — season year (`2026`) or `legacy`
 * - `q` — free-text search over title, channel and description
 * - `channel` — exact channel display name (case-insensitive)
 * - `competitors` — `|`-separated school or team phrases; keeps rounds whose
 *   aff/neg team (or, with no teams recorded, title) contains one as whole words
 * - `styles` — comma-separated numeric debate styles; keeps rounds in any of them
 * - `excludeStyles` — comma-separated styles to omit (Hide categories); lectures
 *   with no numeric style stay
 * - `excludeCategories` — comma-separated lecture category slugs to omit (Hide
 *   categories); ignored when `category` is set so own-page access stays
 * - `ids` — comma-separated id allow-list (used by the favourites filter)
 * - `excludeIds` — comma-separated id deny-list (used to keep hidden videos
 *   out of both the grid and the facet counts)
 * - `sort` — `Views` or `Recency` (default)
 * - `limit` / `offset` — page size (max 200) and page start
 * - `cursor` — keyset cursor from the previous page's `nextCursor`
 * - `facets` — `1` to include the season/style dropdown counts
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const sourceParam = searchParams.get("source");
  const source: VideoQueryParams["source"] =
    sourceParam === "round" || sourceParam === "lecture" ? sourceParam : "all";

  const styleParam = Number.parseInt(searchParams.get("style") ?? "", 10);
  const limitParam = Number.parseInt(searchParams.get("limit") ?? "", 10);
  const offsetParam = Number.parseInt(searchParams.get("offset") ?? "", 10);
  const idsParam = searchParams.get("ids");
  const excludeIdsParam = searchParams.get("excludeIds");
  const competitorsParam = searchParams.get("competitors");
  const stylesParam = searchParams.get("styles");
  const excludeStylesParam = searchParams.get("excludeStyles");
  const excludeCategoriesParam = searchParams.get("excludeCategories");

  const params: VideoQueryParams = {
    source,
    lecturesOnly: searchParams.get("lecturesOnly") === "1",
    topPicksOnly: searchParams.get("topPicks") === "1",
    categoryKey: searchParams.get("category") || null,
    style: Number.isFinite(styleParam) ? styleParam : null,
    year: searchParams.get("year"),
    q: searchParams.get("q"),
    channel: searchParams.get("channel"),
    competitors: competitorsParam ? competitorsParam.split("|") : null,
    styles: stylesParam
      ? stylesParam.split(",").map((s) => Number.parseInt(s, 10)).filter(Number.isFinite)
      : null,
    excludeStyles: excludeStylesParam
      ? excludeStylesParam.split(",").map((s) => Number.parseInt(s, 10)).filter(Number.isFinite)
      : null,
    excludeCategories: excludeCategoriesParam
      ? excludeCategoriesParam.split(",").map((key) => key.trim()).filter(Boolean)
      : null,
    ids: idsParam ? idsParam.split(",").map((id) => id.trim()).filter(Boolean).slice(0, 500) : null,
    excludeIds: excludeIdsParam
      ? excludeIdsParam.split(",").map((id) => id.trim()).filter(Boolean).slice(0, 500)
      : null,
    sort: searchParams.get("sort"),
    limit: Number.isFinite(limitParam) ? limitParam : undefined,
    offset: Number.isFinite(offsetParam) ? offsetParam : 0,
    cursor: searchParams.get("cursor"),
  };

  // The favourites filter sends an explicit id list; an empty list means the
  // user has no favourites yet, which must return nothing rather than
  // everything.
  if (idsParam !== null && (params.ids?.length ?? 0) === 0) {
    return NextResponse.json({
      videos: [],
      total: 0,
      offset: params.offset ?? 0,
      limit: params.limit ?? 0,
      hasMore: false,
      facets: searchParams.get("facets") === "1" ? { yearCounts: {}, styleCounts: {} } : undefined,
      backend: "sql",
    });
  }

  const cacheable = !idsParam && !excludeIdsParam;
  if (cacheable) {
    const cached = await readEdgeJson(request.url, 60_000);
    if (cached) return cached;
  }

  try {
    const page = await getVideoPage(params, searchParams.get("facets") === "1");
    if (cacheable) return writeEdgeJson(request.url, page);
    return NextResponse.json(page);
  } catch (error) {
    if (isD1Overloaded(error)) {
      if (cacheable) {
        const stale = await readEdgeJson(request.url, 60_000, true);
        if (stale) return stale;
      }
      return busyResponse();
    }
    console.error("Failed to load videos", error);
    return NextResponse.json({ error: "Failed to load videos" }, { status: 500 });
  }
}
