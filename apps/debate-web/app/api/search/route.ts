/**
 * Public search endpoint for the imported debate-card corpus.
 *
 * The admin Parquet importer writes normalized rows to `debate_cards`.  This
 * route is deliberately the other half of that feature: `/research/cards` reads those
 * rows directly instead of falling back to a separate in-memory demo corpus.
 *
 * The query building and row mapping live in `@/lib/search/debate-card-search`
 * so the SQL this issues is unit tested against a real SQLite database — the
 * route's catch-all turns a malformed query into an empty result list rather
 * than an error, which is exactly how a broken `where` clause hid here before.
 *
 * Card text is matched through the FTS5 index in `@/lib/search/card-fts` and
 * ranked by BM25: quoted phrases must match exactly, the word being typed is
 * prefix-matched, and `operator=AND` requires every word (the default, `OR`,
 * ranks cards matching more of them higher). Until the index exists and covers
 * the corpus — or for an underlined-text search, which it cannot express —
 * the route falls back to the `LIKE` search.
 *
 * Since card text moved to R2, a card's body is no longer in `debate_cards`,
 * so the main index only sees its tag, highlights, cite and block titles. An
 * all-text search therefore tops up the results from the body index
 * (`@/lib/search/card-body-fts`): cards found in those fields come first,
 * then cards whose body alone matches.
 *
 * Each card carries its stored `sourceUrl` and, once the admin URL recheck
 * has covered it, a `urlCheck` (`@/lib/search/card-url-checks`) the result
 * list and reader turn into a status icon on the source link.
 *
 * When D1 answers "overloaded", the route stops sending it work for a few
 * seconds and answers `503 { busy: true }` with `Retry-After`, rather than
 * trying fallback queries that would each fail the same way and keep the
 * database overloaded. An index check that fails no longer drops the search
 * to the `LIKE` scan either — that scan is the heaviest query here.
 *
 * Metered by plan tier (`@debate-ai/webview/src/lib/stripe/limits.ts`): each search counts toward
 * the caller's `cardSearchesPerDay` (per IP when signed out) and returns at
 * most the tier's `cardSearchResults` cards.
 */
import { type NextRequest, NextResponse } from "next/server";
import { hydrateCardText, hydrateCaselistDocHtml } from "@/lib/search/card-text-store";
import { attachCardUrlChecks } from "@/lib/search/card-url-checks";
import { getCloudflareContext, getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context";
import {
  caselistDocuments,
  debateCards,
  youtubeRoundVideos,
  type CaselistDocumentRow,
  type DebateCardRow,
} from "@/lib/database/schema";
import { desc, or } from "drizzle-orm";
import { getUserId } from "@/lib/auth/session";
import { limitsFor } from "@debate-ai/webview/lib/stripe/limits";
import { consumeDailyUsage, getUserTier, limitMessage, planLimitHeaders, usageSubject } from "@/lib/stripe/usage";
import {
  buildCardSearchOrderBy,
  buildCardSearchWhere,
  buildRecentCardOrderBy,
  contains,
  mapCaselistDocumentToSearchResult,
  mapDebateCardToSearchResult,
  mapRoundVideoToSearchResult,
  readSearchKind,
  readSearchScope,
  sortSearchResults,
} from "@/lib/search/debate-card-search";
import { CITE_NOCASE_INDEX, cardSortIndexes } from "@/lib/search/card-search-indexes";
import {
  SORT_INDEX_SCAN_MIN_MATCHES,
  buildAuthorFtsMatch,
  buildFtsMatch,
  cardFtsState,
  countCardFtsMatches,
  ftsColumnsForScope,
  readFtsOperator,
  searchCardsInSortOrder,
  searchCardsRanked,
} from "@/lib/search/card-fts";
import { searchCardBodies } from "@/lib/search/card-body-fts";
import { TIMED_OUT, withinDeadline } from "@debate-ai/webview/lib/search/deadline";
import { describeError, isD1Overloaded } from "@/lib/database/errors";
import { readEdgeJson, writeEdgeJson } from "@/lib/api/edge-json-cache";
import { BUSY_RETRY_AFTER_SECONDS } from "@/lib/api/route-errors";
import { ensureAuthorsSharedCitesSeeded } from "@/lib/authors/ingest-authors-shared-cites";
import type { CardTextBucket } from "@/lib/search/card-text-store";

/**
 * The search `/research/cards` opens with (no term, no filter) is the same
 * list for everyone on a plan, and it orders the whole `debate_cards` table
 * by import time, which has no index to read it from. Each Worker isolate
 * keeps that list for a few minutes instead of re-sorting the corpus on every
 * page open. Usage is still counted per request, before the cache is read.
 */
const BROWSE_CACHE_TTL_MS = 5 * 60 * 1000;
const browseCache = new Map<string, { at: number; results: unknown[] }>();

/** Fresh cache for a repeated public search. */
const SEARCH_CACHE_TTL_MS = 60 * 1000;
/** How long a cached search may still answer after D1 is overloaded. */
const SEARCH_CACHE_STALE_MS = 10 * 60 * 1000;
const searchCache = new Map<string, { at: number; body: Record<string, unknown> }>();

function searchCacheKey(request: NextRequest, resultLimit: number): string {
  return `${request.nextUrl.search}|${resultLimit}`;
}

/** Shared Cache API key: same query and result cap, no cookies. */
function searchCacheUrl(request: NextRequest, resultLimit: number): string {
  const url = new URL(request.nextUrl.href);
  url.searchParams.set("_n", String(resultLimit));
  return url.toString();
}

async function rememberSearch(request: NextRequest, resultLimit: number, body: Record<string, unknown>): Promise<void> {
  const cacheKey = searchCacheKey(request, resultLimit);
  storeSearch(cacheKey, body);
  storeSearch(`${request.nextUrl.search}|busy`, body);
  await writeEdgeJson(searchCacheUrl(request, resultLimit), body, SEARCH_CACHE_TTL_MS / 1000).catch(() => undefined);
  // Same body, keyed without the result cap, so an overloaded request can
  // still serve stale results before the tier lookup runs.
  await writeEdgeJson(request.nextUrl.href, body, SEARCH_CACHE_TTL_MS / 1000).catch(() => undefined);
}

async function cachedSearchResponse(
  request: NextRequest,
  resultLimit: number,
  allowStale = false,
): Promise<Response | undefined> {
  const fresh = cachedSearch(searchCacheKey(request, resultLimit), allowStale ? SEARCH_CACHE_STALE_MS : SEARCH_CACHE_TTL_MS);
  if (fresh) return NextResponse.json(fresh);
  return readEdgeJson(
    searchCacheUrl(request, resultLimit),
    SEARCH_CACHE_TTL_MS,
    allowStale,
  );
}

function cachedSearch(key: string, maxAgeMs: number): Record<string, unknown> | undefined {
  const hit = searchCache.get(key);
  if (!hit || Date.now() - hit.at >= maxAgeMs) return undefined;
  return hit.body;
}

function storeSearch(key: string, body: Record<string, unknown>): void {
  if (searchCache.size >= 200) searchCache.clear();
  searchCache.set(key, { at: Date.now(), body });
}

/**
 * How long each query may run before the route stops waiting for it. Ranked
 * FTS gets the first slot; past it, the unranked FTS query (the first matches
 * the inverted index yields, no BM25 sort) gets the second. The `LIKE` scan,
 * used only when the index can't serve the search, gets the third. A query
 * that runs out answers with `timedOut: true` and whatever it could return, so
 * the whole request stays well inside the client's own timeout.
 */
const RANKED_TIMEOUT_MS = 2_500;
const UNRANKED_TIMEOUT_MS = 2_000;
const LIKE_TIMEOUT_MS = 4_000;
/** How long the body-index top-up may run after the main index answered. */
const BODY_TIMEOUT_MS = 2_000;

/**
 * Searches whose ranked query ran out of time recently. A query that times out
 * is not cancelled — D1 finishes the BM25 sort anyway — so asking for the same
 * ranking again (the same term re-run, paged, or re-sorted in the browser)
 * spends that work a second time only to time out again. For a while after,
 * such a search goes straight to the unranked query.
 */
const SLOW_RANKED_TTL_MS = 10 * 60 * 1000;
const SLOW_RANKED_MAX = 500;
const slowRanked = new Map<string, number>();

/**
 * Until when this isolate stops sending searches to D1 after D1 answered
 * "overloaded". Every statement in D1's 10-second window fails the same way,
 * so more queries only add load.
 */
let busyUntil = 0;

/** The answer while D1 is overloaded: no results, and when to try again. */
function busyResponse() {
  return NextResponse.json(
    { results: [], total: 0, busy: true, error: "Card search is busy right now. Try again in a few seconds." },
    { status: 503, headers: { "Retry-After": String(BUSY_RETRY_AFTER_SECONDS) } },
  );
}

/** Notes that D1 is overloaded, so this isolate holds off for {@link BUSY_RETRY_AFTER_SECONDS}. */
function markBusy(now = Date.now()) {
  busyUntil = now + BUSY_RETRY_AFTER_SECONDS * 1000;
}

/**
 * Seeds journal References into Shared Cites once per isolate when missing.
 * Failures are logged and ignored so an empty authors seed never blanks search.
 */
let authorsSharedCitesEnsure: Promise<void> | undefined;

async function ensureAuthorsRefsInSharedCites(db: Awaited<ReturnType<typeof getDBFromContext>>): Promise<void> {
  authorsSharedCitesEnsure ??= (async () => {
    try {
      const textBucket =
        (getCloudflareContext()?.env?.CARD_TEXT as CardTextBucket | undefined) ?? null;
      await ensureAuthorsSharedCitesSeeded(db, { actor: "search-ensure", textBucket });
    } catch (error) {
      console.error("authors: Shared Cites ensure failed", error);
      authorsSharedCitesEnsure = undefined;
    }
  })();
  await authorsSharedCitesEnsure;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const sortBy = searchParams.get("sort") || "_text_match:desc";
  const kind = readSearchKind(searchParams);
  const term = (searchParams.get("q") || "").trim();

  const scope = readSearchScope(searchParams);
  const filterInput = {
    year: searchParams.get("year") || "",
    school: searchParams.get("school") || "",
    team: searchParams.get("team") || "",
    tournament: searchParams.get("tournament") || "",
    author: searchParams.get("author") || "",
    event: searchParams.get("event") || "",
    source: searchParams.get("source") || "",
    sourceType: searchParams.get("sourceType") || "",
    ...scope,
  };
  const where = buildCardSearchWhere({ query: searchParams.get("q") || "", ...filterInput });

  if (Date.now() < busyUntil) {
    const stale = cachedSearch(`${request.nextUrl.search}|busy`, SEARCH_CACHE_STALE_MS);
    if (stale) return NextResponse.json(stale);
    const edgeStale = await readEdgeJson(request.nextUrl.href, SEARCH_CACHE_TTL_MS, true);
    if (edgeStale) return edgeStale;
    return busyResponse();
  }

  try {
    const db = await getCorpusDBFromContext();
    const userId = await getUserId();
    const tier = await getUserTier(db, userId);
    const limits = limitsFor(tier);
    const usage = await consumeDailyUsage(db, usageSubject(userId, request), "cardSearches", limits);
    if (!usage.allowed) {
      return NextResponse.json(
        { results: [], total: 0, error: limitMessage("cardSearches", usage, tier), limit: usage.limit, tier },
        { status: 429, headers: planLimitHeaders("cardSearches") },
      );
    }

    const cached = await cachedSearchResponse(request, limits.cardSearchResults);
    if (cached) return cached;

    // The Outlines and Debates toggles list the most recently uploaded
    // documents and round videos, narrowed by the search term when there is one.
    if (kind === "outlines") {
      const rows = await db
        .select()
        .from(caselistDocuments)
        .where(
          term
            ? or(
                contains(caselistDocuments.fileName, term),
                contains(caselistDocuments.school, term),
                contains(caselistDocuments.team, term),
              )
            : undefined,
        )
        .orderBy(desc(caselistDocuments.ingestedAt), desc(caselistDocuments.id))
        .limit(limits.cardSearchResults);
      const docs = await hydrateCaselistDocHtml(rows as CaselistDocumentRow[]);
      const body = { results: docs.map(mapCaselistDocumentToSearchResult), total: docs.length };
      await rememberSearch(request, limits.cardSearchResults, body);
      return NextResponse.json(body);
    }
    if (kind === "debates") {
      const rows = await db
        .select()
        .from(youtubeRoundVideos)
        .where(
          term
            ? or(
                contains(youtubeRoundVideos.title, term),
                contains(youtubeRoundVideos.channel, term),
                contains(youtubeRoundVideos.tournament, term),
                contains(youtubeRoundVideos.aff, term),
                contains(youtubeRoundVideos.neg, term),
              )
            : undefined,
        )
        .orderBy(desc(youtubeRoundVideos.publishedAt), desc(youtubeRoundVideos.createdAt))
        .limit(limits.cardSearchResults);
      const body = { results: rows.map(mapRoundVideoToSearchResult), total: rows.length };
      await rememberSearch(request, limits.cardSearchResults, body);
      return NextResponse.json(body);
    }

    // Journal References from authors-snapshot live in debate_cards once seeded.
    await ensureAuthorsRefsInSharedCites(db);

    // Only order by indexes that exist: without them the sort runs over the
    // whole corpus and keeps D1 busy long after this request gave up on it.
    const indexes = await cardSortIndexes(db);
    const explicitOrder = buildCardSearchOrderBy(sortBy, indexes);

    // A term goes through the full-text index when it can: BM25 relevance
    // unless an explicit sort (most read) was chosen. With no term, an author
    // filter goes through it too when the `cite` index it would read is
    // missing — otherwise a rare name scans every card looking for matches.
    const columns = term ? ftsColumnsForScope(scope) : null;
    const authorMatch =
      !term && filterInput.author.trim() && !indexes.has(CITE_NOCASE_INDEX) ? buildAuthorFtsMatch(filterInput.author) : "";
    const match = term
      ? columns === null
        ? ""
        : buildFtsMatch(term, { operator: readFtsOperator(searchParams), prefixLastWord: true, columns })
      : authorMatch;
    // The body index has a single column, so it only serves all-text searches.
    const bodyMatch =
      match && columns === undefined
        ? buildFtsMatch(term, { operator: readFtsOperator(searchParams), prefixLastWord: true })
        : "";
    /** Adds body-only matches after `found`, up to the plan's result count. */
    const withBodyMatches = async (found: DebateCardRow[], filters: ReturnType<typeof buildCardSearchWhere>, ranked: boolean) => {
      const room = limits.cardSearchResults - found.length;
      if (!bodyMatch || room <= 0) return found;
      const extra = await withinDeadline(
        searchCardBodies(db, bodyMatch, filters, room, found.map((card) => card.id), explicitOrder, ranked),
        BODY_TIMEOUT_MS,
      );
      return extra === TIMED_OUT ? found : [...found, ...extra];
    };
    // An index that could not be checked is still tried: it almost always
    // exists, and the `LIKE` fallback would scan the whole table.
    const ftsState = match ? await cardFtsState(db) : "incomplete";
    if (match && ftsState !== "incomplete") {
      try {
        const filters = buildCardSearchWhere(filterInput);
        // Ranking sorts every match, and a word that matches a large slice of
        // the corpus leaves most of the corpus to sort — the temp B-tree that
        // ran the default "Recent & Popular" search past the deadline. Past a
        // few thousand matches, walk the sort index instead and let the LIMIT
        // stop the scan.
        const bySortIndex =
          explicitOrder.length > 0 &&
          (await countCardFtsMatches(db, match)) >= SORT_INDEX_SCAN_MIN_MATCHES;
        const runSearch = (ranked: boolean) =>
          bySortIndex
            ? searchCardsInSortOrder(db, match, filters, limits.cardSearchResults, explicitOrder)
            : searchCardsRanked(db, match, filters, limits.cardSearchResults, explicitOrder, ranked);
        const slowKey = `${match}|${sortBy}|${JSON.stringify(filterInput)}|${limits.cardSearchResults}`;
        const slowAt = slowRanked.get(slowKey);
        // The skip is a note that *this* plan was too slow; the index walk is a
        // different plan and is never skipped.
        const skipRanked = !bySortIndex && slowAt !== undefined && Date.now() - slowAt < SLOW_RANKED_TTL_MS;
        const ranked = skipRanked ? TIMED_OUT : await withinDeadline(runSearch(true), RANKED_TIMEOUT_MS);
        if (ranked === TIMED_OUT && !skipRanked && !bySortIndex) {
          if (slowRanked.size >= SLOW_RANKED_MAX) slowRanked.clear();
          slowRanked.set(slowKey, Date.now());
        }
        if (ranked !== TIMED_OUT) {
          const cards = await withBodyMatches(ranked, filters, true);
          const results = sortSearchResults((await attachCardUrlChecks(db, await hydrateCardText(cards))).map(mapDebateCardToSearchResult), sortBy);
          const body = { results, total: results.length };
          await rememberSearch(request, limits.cardSearchResults, body);
          return NextResponse.json(body);
        }
        // BM25 sorts every match, and a common word matches most of the corpus.
        // The unranked query stops at the limit, so it answers in time.
        const quick = await withinDeadline(
          searchCardsRanked(db, match, filters, limits.cardSearchResults, explicitOrder, false),
          UNRANKED_TIMEOUT_MS,
        );
        const quickCards = await withBodyMatches(quick === TIMED_OUT ? [] : quick, filters, false);
        const results = sortSearchResults((await attachCardUrlChecks(db, await hydrateCardText(quickCards))).map(mapDebateCardToSearchResult), sortBy);
        const body = { results, total: results.length, timedOut: true };
        await rememberSearch(request, limits.cardSearchResults, body);
        return NextResponse.json(body);
      } catch (error) {
        if (isD1Overloaded(error)) throw error;
        console.error("Ranked card search failed; falling back to LIKE:", error);
      }
    }

    // Quotes: an explicit sort (most read, season…) wins; otherwise newest first.
    const browseKey = where === undefined ? `${kind ?? ""}|${sortBy}|${limits.cardSearchResults}` : null;
    const browseHit = browseKey ? browseCache.get(browseKey) : undefined;
    if (browseHit && Date.now() - browseHit.at < BROWSE_CACHE_TTL_MS) {
      const body = { results: browseHit.results, total: browseHit.results.length };
      await rememberSearch(request, limits.cardSearchResults, body);
      return NextResponse.json(body);
    }

    const orderBy = explicitOrder.length > 0 || kind !== "quotes" ? explicitOrder : buildRecentCardOrderBy();
    const cards = await withinDeadline(
      db.select().from(debateCards).where(where).orderBy(...orderBy).limit(limits.cardSearchResults) as Promise<DebateCardRow[]>,
      LIKE_TIMEOUT_MS,
    );
    if (cards === TIMED_OUT && !bodyMatch) return NextResponse.json({ results: [], total: 0, timedOut: true });
    const found = await withBodyMatches(cards === TIMED_OUT ? [] : cards, buildCardSearchWhere(filterInput), true);
    const results = sortSearchResults((await attachCardUrlChecks(db, await hydrateCardText(found))).map(mapDebateCardToSearchResult), sortBy);
    if (browseKey) browseCache.set(browseKey, { at: Date.now(), results });

    const body = { results, total: results.length, ...(cards === TIMED_OUT ? { timedOut: true } : {}) };
    await rememberSearch(request, limits.cardSearchResults, body);
    return NextResponse.json(body);
  } catch (error) {
    if (isD1Overloaded(error)) {
      markBusy();
      console.warn("Card search busy: D1 is overloaded");
      const stale = cachedSearch(`${request.nextUrl.search}|busy`, SEARCH_CACHE_STALE_MS);
      if (stale) return NextResponse.json(stale);
      const edgeStale = await readEdgeJson(request.nextUrl.href, SEARCH_CACHE_TTL_MS, true);
      if (edgeStale) return edgeStale;
      return busyResponse();
    }
    console.error("Search error:", describeError(error));
    return NextResponse.json({ results: [], total: 0 });
  }
}
