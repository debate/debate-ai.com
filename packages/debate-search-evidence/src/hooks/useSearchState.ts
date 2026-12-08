/**
 * @fileoverview Hook for managing CARD search state, filters, and API fetching.
 *
 * Encapsulates all search-related state including the search term, filters,
 * sort order, result selection, and debounced API fetching. Provides a single
 * source of truth for the search sidebar and result navigation.
 *
 * @module components/debate/DebateCardSearch/hooks/useSearchState
 */

"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { SearchFilters } from "../components/search/ResearchSearchSidebar";
import type { SearchResult } from "../types";
import {
  DEFAULT_SEARCH_FILTERS,
  SEARCH_DEBOUNCE_MS,
  buildSearchUrl,
  readCardsSearchParams,
} from "../lib/search-query";
import { isTypingTarget, nextSelectionIndex } from "../lib/result-navigation";
import {
  DEFAULT_SEARCH_SORT,
  isDefaultSearch,
  readDefaultSearchCache,
  writeDefaultSearchCache,
} from "../lib/default-search-cache";
import {
  buildCiteSlugFromCard,
  findBestCiteMatch,
  normalizeAuthorToken,
  readCiteSlugFromPath,
  syncCitePath,
  type CiteSlugParts,
} from "../lib/cite-slug";

/**
 * Seconds before a search request is given up on. The
 * server stops waiting on its own queries well before this and answers with
 * whatever it has (`timedOut: true`), so this only catches a stalled network.
 */
const SEARCH_TIMEOUT_S = 10;

/**
 * Automatic retries of a search the server answered `503 { busy: true }` —
 * D1 refusing work for a few seconds. One retry after its `Retry-After`
 * (capped) usually lands once the database has recovered.
 */
const BUSY_RETRIES = 1;
const BUSY_RETRY_DEFAULT_S = 5;
const BUSY_RETRY_MAX_S = 10;

/** Seconds to wait before retrying a busy answer, from its `Retry-After`. */
export function busyRetryDelaySeconds(retryAfter: string | null): number {
  const seconds = Number(retryAfter);
  if (!retryAfter || !Number.isFinite(seconds) || seconds <= 0) return BUSY_RETRY_DEFAULT_S;
  return Math.min(BUSY_RETRY_MAX_S, seconds);
}

/** Options for {@link useSearchState}'s `setSearchTerm`. */
export interface SetSearchTermOptions {
  /**
   * Search straight away instead of waiting out the typing debounce — for a
   * committed query (Enter, a picked suggestion) rather than a keystroke.
   */
  immediate?: boolean;
}

/** Params that open the page on a pre-filled search instead of the default one. */
const PREFILL_PARAMS = [
  "q",
  "year",
  "school",
  "team",
  "tournament",
  "event",
  "source",
  "sourceType",
  "searchOutlines",
  "searchRoundSpeeches",
  "searchQuotes",
];

function hasPrefillParams(params: URLSearchParams): boolean {
  return PREFILL_PARAMS.some((k) => params.has(k));
}

/** True when the address bar is a `/cite/{slug}` permalink. */
function hasCitePath(pathname?: string): boolean {
  if (typeof window === "undefined" && pathname == null) return false;
  return readCiteSlugFromPath(pathname ?? window.location.pathname) != null;
}

/** Prefills from `/cite/{slug}` or from `/research/cards?…` query params. */
function hasOpeningPrefill(params: URLSearchParams, pathname?: string): boolean {
  return hasCitePath(pathname) || hasPrefillParams(params);
}

/**
 * Manages search state including term, filters, sorting, results, and selection.
 *
 * Fetches the default search as soon as the page mounts, showing the results
 * cached from the last visit until it returns, then fetches with a 300ms
 * debounce whenever the search term, sort order, or filters change. Supports keyboard navigation with arrow keys
 * to cycle through results.
 *
 * @returns All search state values and their setters, plus computed helpers.
 */
export function useSearchState() {
  const searchParams = useSearchParams();
  const urlSearch = searchParams.toString();
  const [searchTerm, setSearchTermState] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [selectedResult, setSelectedResult] = useState<SearchResult | null>(
    null,
  );
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [sortBy, setSortBy] = useState(DEFAULT_SEARCH_SORT);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS);
  const [loading, setLoading] = useState(true);
  /** The most recent request's failure, shown in the list when it returns nothing. */
  const [searchError, setSearchError] = useState<string | null>(null);

  /**
   * Sequence number of the most recently issued request.
   *
   * Debounced searches can still overlap when one query is slower than the
   * next, and a late response would otherwise overwrite newer results with
   * stale ones. Only the newest request is allowed to set state.
   */
  const requestId = useRef(0);

  /**
   * True while the list shows the cached default results from the last
   * visit. The refresh that replaces them runs without the loading state, so
   * the list stays on screen rather than flashing to a spinner.
   */
  const showingCachedDefault = useRef(false);

  /** The first fetch runs at once; only later changes wait out the debounce. */
  const firstFetch = useRef(true);

  /** Aborts the request in flight, so a superseded search stops downloading. */
  const inFlight = useRef<AbortController | null>(null);

  /** The debounced search waiting to go out, if any. */
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Set by a committed query so the next fetch skips the debounce. */
  const skipDebounce = useRef(false);

  /** The automatic retry of a busy search, if one is waiting. */
  const busyRetry = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** The term as last set, read by {@link setSearchTerm} without re-creating it. */
  const latestTerm = useRef("");

  /**
   * Cite slug the page was opened with (or navigated to via popstate). When
   * set, the next result list is scanned for a matching card and that card is
   * selected — so `/cite/Brooks23nytimes` lands on Brooks.
   */
  const pendingCite = useRef<CiteSlugParts | null>(
    typeof window !== "undefined" ? readCiteSlugFromPath(window.location.pathname) : null,
  );

  /** Suppresses URL writes while applying a pending cite deep-link. */
  const syncingCite = useRef(false);

  /**
   * True after the first URL sync (cache or deep-link). Soft-nav back to bare
   * `/research/cards` then clears a prior kind flag instead of re-showing cache.
   */
  const didInitialUrlSync = useRef(false);

  /**
   * Cite slug the page was opened with (or navigated to via popstate). When
   * set, the next result list is scanned for a matching card and that card is
   * selected — so `/cite/Brooks23nytimes` lands on Brooks.
   */
  const pendingCite = useRef<CiteSlugParts | null>(
    typeof window !== "undefined" ? readCiteSlugFromPath(window.location.pathname) : null,
  );

  /** Suppresses URL writes while applying a pending cite deep-link. */
  const syncingCite = useRef(false);

  /**
   * Starts / updates the search from the URL: `/cite/{slug}`, or
   * `/research/cards?q=…&year=…&event=…` / `?searchOutlines=1`. Re-applies when
   * the query string changes; the debounced fetch below picks it up.
   */
  useEffect(() => {
    const cite = readCiteSlugFromPath(
      typeof window !== "undefined" ? window.location.pathname : "",
    );
    if (cite) {
      didInitialUrlSync.current = true;
      pendingCite.current = cite;
      latestTerm.current = cite.name;
      setSearchTermState(cite.name);
      setFilters({
        ...DEFAULT_SEARCH_FILTERS,
        author: cite.name,
        searchQuotes: true,
      });
      return;
    }

    const params = new URLSearchParams(urlSearch);
    if (!hasPrefillParams(params)) {
      if (!didInitialUrlSync.current) {
        didInitialUrlSync.current = true;
        // The default search: show last visit's results while it refreshes.
        const cached = readDefaultSearchCache();
        if (cached) {
          showingCachedDefault.current = true;
          setSearchResults(cached.results);
          setTotalResults(cached.total);
          setLoading(false);
        }
        return;
      }
      // Soft-nav to bare Shared Cites after a deep-link: drop the prior kind/term.
      latestTerm.current = "";
      setSearchTermState("");
      setFilters(DEFAULT_SEARCH_FILTERS);
      return;
    }
    didInitialUrlSync.current = true;
    const initial = readCardsSearchParams(params);
    latestTerm.current = initial.searchTerm;
    setSearchTermState(initial.searchTerm);
    // A kind flag in the URL (Outlines / Debates / Quotes) picks that toggle;
    // otherwise a pre-filled term link stays on Quotes.
    const kindFromUrl =
      initial.filters.searchOutlines ||
      initial.filters.searchRoundSpeeches ||
      initial.filters.searchQuotes;
    setFilters(kindFromUrl ? initial.filters : { ...initial.filters, searchQuotes: true });
  }, [urlSearch]);

  /**
   * Select a search result by reference and index.
   * Also used by keyboard navigation and click handlers.
   * Writes `/cite/{slug}` into the address bar so the open card is shareable.
   */
  const selectResult = useCallback((result: SearchResult, index: number) => {
    setSelectedResult(result);
    setSelectedIndex(index);
    if (syncingCite.current) return;
    const slug = buildCiteSlugFromCard(result);
    if (slug) syncCitePath(slug, "push");
  }, []);

  /**
   * Arrow-key navigation between search results.
   *
   * Keystrokes aimed at a text field are left alone — this listener is on
   * `window`, so without that check every arrow press inside the search box
   * moved the selection instead of the caret.
   */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;

      const next = nextSelectionIndex(e.key, selectedIndex, searchResults.length);
      if (next === null) return;

      e.preventDefault();
      selectResult(searchResults[next], next);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIndex, searchResults, selectResult]);

  /**
   * Browser back/forward through cite permalinks: re-apply the slug as a
   * pending match against the current result list, or clear the selection
   * when leaving `/cite/…`.
   */
  useEffect(() => {
    const onPopState = () => {
      const cite = readCiteSlugFromPath(window.location.pathname);
      pendingCite.current = cite;
      if (!cite) {
        setSelectedResult(null);
        setSelectedIndex(-1);
        return;
      }
      // Prefer matching against what is already on screen; otherwise re-search.
      setSearchTermState((term) => {
        if (normalizeAuthorToken(term) === normalizeAuthorToken(cite.name)) return term;
        latestTerm.current = cite.name;
        return cite.name;
      });
      setFilters((prev) =>
        normalizeAuthorToken(prev.author) === normalizeAuthorToken(cite.name)
          ? prev
          : { ...prev, author: cite.name, searchQuotes: true },
      );
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /**
   * When a `/cite/{slug}` deep-link is pending, pick the best matching card
   * from the current result list once it arrives.
   */
  useEffect(() => {
    const cite = pendingCite.current;
    if (!cite || loading || searchResults.length === 0) return;
    const match = findBestCiteMatch(cite, searchResults);
    if (!match) return;
    const index = searchResults.indexOf(match);
    if (index < 0) return;
    pendingCite.current = null;
    syncingCite.current = true;
    setSelectedResult(match);
    setSelectedIndex(index);
    const slug = buildCiteSlugFromCard(match);
    if (slug) syncCitePath(slug, "replace");
    syncingCite.current = false;
  }, [loading, searchResults]);

  /**
   * Build query params from current state and fetch results from the search API.
   * Resets selection on each new fetch.
   */
  const fetchResults = useCallback(async (attempt = 0) => {
    pendingTimer.current = null;
    if (busyRetry.current) {
      clearTimeout(busyRetry.current);
      busyRetry.current = null;
    }
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const id = ++requestId.current;
    const query = { searchTerm, sortBy, filters };
    const isDefault = isDefaultSearch(query);
    if (!(isDefault && showingCachedDefault.current)) setLoading(true);
    showingCachedDefault.current = false;
    setSearchError(null);
    const timeout = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_S * 1000);
    try {
      // Plain fetch rather than grab: grab keys cancellation by path, and every
      // query is a different path, so it never aborted a superseded search.
      const response = await fetch(buildSearchUrl(query), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      // Plan-limit and error answers still carry `{ results, total, error }`.
      const data = (await response.json().catch(() => null)) as
        | { results?: SearchResult[]; total?: number; error?: string; busy?: boolean; timedOut?: boolean }
        | null;
      if (id !== requestId.current) return;
      if (data?.busy) {
        // The database is shedding load. Keep last visit's default results on
        // screen rather than blanking the list, and try once more shortly.
        const cached = isDefault ? readDefaultSearchCache() : null;
        setSearchResults(cached?.results ?? []);
        setTotalResults(cached?.total ?? 0);
        if (attempt < BUSY_RETRIES) {
          busyRetry.current = setTimeout(() => {
            busyRetry.current = null;
            if (id === requestId.current) void fetchLatest.current(attempt + 1);
          }, busyRetryDelaySeconds(response.headers.get("Retry-After")) * 1000);
          setSearchError("Card search is busy right now. Retrying in a few seconds…");
        } else {
          setSearchError("Card search is busy right now. Try again in a few seconds.");
        }
        setSelectedResult(null);
        setSelectedIndex(-1);
        return;
      }
      const results = Array.isArray(data?.results) ? data.results : [];
      setSearchResults(results);
      setTotalResults(typeof data?.total === "number" ? data.total : results.length);
      if (isDefault && !data?.error && !data?.busy && !data?.timedOut && response.ok) {
        writeDefaultSearchCache(results, results.length);
      }
      if (data?.error) {
        setSearchError(data.error);
      } else if (data?.timedOut && results.length === 0) {
        setSearchError("Search timed out. Try a more specific query.");
      } else if (!response.ok) {
        setSearchError(`Search failed (${response.status}).`);
      } else {
        setSearchError(null);
      }
      setSelectedResult(null);
      setSelectedIndex(-1);
    } catch (error) {
      if (id !== requestId.current) return;
      console.error("Failed to fetch search results:", error);
      setSearchResults([]);
      setTotalResults(0);
      setSearchError(error instanceof DOMException && error.name === "AbortError"
        ? "Search timed out. Try again."
        : "Failed to fetch search results. Try again.");
      setSelectedResult(null);
      setSelectedIndex(-1);
    } finally {
      clearTimeout(timeout);
      if (id === requestId.current) {
        inFlight.current = null;
        setLoading(false);
      }
    }
  }, [sortBy, searchTerm, filters]);

  /** The latest {@link fetchResults}, for callers outside the effect below. */
  const fetchLatest = useRef(fetchResults);
  fetchLatest.current = fetchResults;

  /**
   * Debounced search: re-fetch when search term, sort, or filters change.
   *
   * A change retires the previous search at once — its request is aborted and
   * its answer ignored — so results for an older query can never land after
   * the newer one was typed, even during the debounce window.
   */
  useEffect(() => {
    // Opening the page has nothing to debounce: the default search goes out
    // straight away. A pre-filled link still waits, because the state it
    // sets on mount replaces this first query.
    if (firstFetch.current) {
      firstFetch.current = false;
      if (
        !hasOpeningPrefill(
          new URLSearchParams(urlSearch),
          typeof window !== "undefined" ? window.location.pathname : undefined,
        )
      ) {
        void fetchResults();
        return;
      }
    }
    if (busyRetry.current) {
      clearTimeout(busyRetry.current);
      busyRetry.current = null;
    }
    if (inFlight.current) {
      inFlight.current.abort();
      inFlight.current = null;
      requestId.current++;
    }
    if (skipDebounce.current) {
      skipDebounce.current = false;
      void fetchResults();
      return;
    }
    const timer = setTimeout(() => void fetchResults(), SEARCH_DEBOUNCE_MS);
    pendingTimer.current = timer;
    return () => {
      clearTimeout(timer);
      if (pendingTimer.current === timer) pendingTimer.current = null;
    };
  }, [fetchResults]);

  /** Aborts whatever is still in flight when the page unmounts. */
  useEffect(
    () => () => {
      inFlight.current?.abort();
      if (busyRetry.current) clearTimeout(busyRetry.current);
    },
    [],
  );

  /**
   * Sets the search term. Typing waits out the debounce; a committed query
   * (`{ immediate: true }`) searches straight away — and if the term is already
   * the one waiting on the debounce, that pending search goes out now.
   */
  const setSearchTerm = useCallback(
    (term: string, options?: SetSearchTermOptions) => {
      const changed = term !== latestTerm.current;
      latestTerm.current = term;
      if (options?.immediate) {
        if (changed) {
          skipDebounce.current = true;
        } else if (pendingTimer.current) {
          clearTimeout(pendingTimer.current);
          void fetchLatest.current();
        }
      }
      setSearchTermState(term);
    },
    [],
  );

  return {
    searchTerm,
    setSearchTerm,
    searchResults,
    totalResults,
    selectedResult,
    selectedIndex,
    selectResult,
    sortBy,
    setSortBy,
    filters,
    setFilters,
    loading,
    searchError,
  };
}
