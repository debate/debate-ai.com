/**
 * @fileoverview Network side of the Synergy / authors short-URL audit: expand
 * and validate short links, and try Open Library / Crossref when a citation
 * has no URL.
 *
 * Classification and the static find-query links live in
 * `@debate-ai/help-docs/lib/authors/short-url-audit`. This module only does
 * HTTP against public hosts, behind {@link isSafeArticleUrl}.
 *
 * @module lib/authors/short-url-check
 */
import { isSafeArticleUrl } from "@debate-ai/reading-mode/references";
import {
  isShortUrl,
  shortUrlProvider,
  type ShortUrlProvider,
} from "@debate-ai/help-docs/lib/authors/short-url-audit";
import type { CitationRecord } from "@debate-ai/help-docs/lib/authors/types";

export type ShortUrlCheckStatus = "valid" | "invalid" | "error" | "unsafe";

export interface ShortUrlCheckResult {
  url: string;
  status: ShortUrlCheckStatus;
  statusCode?: number;
  /** Final location after redirects, when the response exposed one. */
  finalUrl?: string;
  provider: ShortUrlProvider | null;
  isShortUrl: boolean;
  error?: string;
}

export type FoundUrlStatus = "found" | "not_found" | "error" | "skipped";

export interface FoundUrlCandidate {
  title: string;
  url: string;
  via: "open-library" | "crossref";
}

export interface FoundUrlResult {
  citationId: string;
  status: FoundUrlStatus;
  url?: string;
  via?: "open-library" | "crossref";
  candidates?: FoundUrlCandidate[];
  error?: string;
}

export type AuditFetcher = (input: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 8_000;

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

/**
 * HEAD (then GET if HEAD is refused) a short or ordinary citation URL.
 * Follows redirects; records the final URL when available.
 */
export async function checkCitationUrl(
  url: string,
  options: { fetch?: AuditFetcher; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<ShortUrlCheckResult> {
  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const provider = shortUrlProvider(url);
  const short = isShortUrl(url);
  const safe = isSafeArticleUrl(url);
  if (!safe.ok) {
    return { url, status: "unsafe", provider, isShortUrl: short, error: safe.reason };
  }

  const attempt = async (method: "HEAD" | "GET"): Promise<ShortUrlCheckResult> => {
    const { signal, clear } = withTimeout(options.signal, timeoutMs);
    try {
      const response = await fetcher(safe.url, {
        method,
        signal,
        redirect: "follow",
        headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
      });
      clear();
      const finalUrl = response.url && response.url !== safe.url ? response.url : undefined;
      if (response.ok) {
        return {
          url: safe.url,
          status: "valid",
          statusCode: response.status,
          ...(finalUrl ? { finalUrl } : {}),
          provider,
          isShortUrl: short,
        };
      }
      return {
        url: safe.url,
        status: "invalid",
        statusCode: response.status,
        ...(finalUrl ? { finalUrl } : {}),
        provider,
        isShortUrl: short,
        error: `HTTP ${response.status}`,
      };
    } catch (error) {
      clear();
      const message = error instanceof Error ? error.message : "Unknown error";
      const timedOut =
        (error instanceof DOMException && error.name === "AbortError") ||
        /aborted|timeout/i.test(message);
      return {
        url: safe.url,
        status: "error",
        provider,
        isShortUrl: short,
        error: timedOut ? `Timeout after ${timeoutMs}ms` : message,
      };
    }
  };

  const head = await attempt("HEAD");
  if (head.status === "valid" || head.status === "error" || head.status === "unsafe") return head;
  // Some shorteners reject HEAD; retry once with GET.
  if (head.statusCode === 405 || head.statusCode === 403 || head.statusCode === 404) {
    const get = await attempt("GET");
    if (get.status !== "error" || head.status === "invalid") {
      // Prefer a successful GET; otherwise keep the clearer HEAD status when GET errors.
      if (get.status === "valid" || get.status === "invalid") return get;
    }
  }
  return head;
}

interface OpenLibraryDoc {
  title?: string;
  key?: string;
  ia?: string[];
  isbn?: string[];
  edition_key?: string[];
}

interface CrossrefItem {
  title?: string[];
  URL?: string;
  DOI?: string;
}

function openLibraryWorkUrl(doc: OpenLibraryDoc): string | undefined {
  if (doc.key?.startsWith("/works/")) return `https://openlibrary.org${doc.key}`;
  if (doc.edition_key?.[0]) return `https://openlibrary.org/books/${doc.edition_key[0]}`;
  if (doc.isbn?.[0]) return `https://openlibrary.org/isbn/${doc.isbn[0]}`;
  return undefined;
}

function titleWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/[a-z0-9][a-z0-9'’-]{2,}/g) ?? [];
}

function titlesAgree(expected: string, candidate: string): boolean {
  const want = new Set(titleWords(expected));
  if (want.size === 0) return false;
  const got = new Set(titleWords(candidate));
  let hit = 0;
  for (const word of want) if (got.has(word)) hit += 1;
  return hit >= Math.min(2, want.size) && hit / want.size >= 0.5;
}

async function searchOpenLibrary(
  citation: Pick<CitationRecord, "title" | "year">,
  fetcher: AuditFetcher,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<FoundUrlCandidate[]> {
  const title = citation.title.trim();
  if (!title) return [];
  const params = new URLSearchParams({ title, limit: "5" });
  if (citation.year && /^\d{4}/.test(citation.year)) params.set("publish_year", citation.year.slice(0, 4));
  const { signal: timed, clear } = withTimeout(signal, timeoutMs);
  try {
    const response = await fetcher(`https://openlibrary.org/search.json?${params}`, {
      method: "GET",
      signal: timed,
      headers: { Accept: "application/json" },
    });
    clear();
    if (!response.ok) return [];
    const body = (await response.json()) as { docs?: OpenLibraryDoc[] };
    const candidates: FoundUrlCandidate[] = [];
    for (const doc of body.docs ?? []) {
      const url = openLibraryWorkUrl(doc);
      const docTitle = doc.title ?? "";
      if (!url || !titlesAgree(title, docTitle)) continue;
      candidates.push({ title: docTitle, url, via: "open-library" });
    }
    return candidates;
  } catch {
    clear();
    return [];
  }
}

async function searchCrossref(
  citation: Pick<CitationRecord, "title" | "year">,
  fetcher: AuditFetcher,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<FoundUrlCandidate[]> {
  const title = citation.title.trim();
  if (!title) return [];
  const params = new URLSearchParams({
    query: title,
    rows: "5",
    mailto: "authors-url-audit@debate-ai.com",
  });
  if (citation.year && /^\d{4}/.test(citation.year)) {
    params.set("filter", `from-pub-date:${citation.year.slice(0, 4)},until-pub-date:${citation.year.slice(0, 4)}`);
  }
  const { signal: timed, clear } = withTimeout(signal, timeoutMs);
  try {
    const response = await fetcher(`https://api.crossref.org/works?${params}`, {
      method: "GET",
      signal: timed,
      headers: { Accept: "application/json" },
    });
    clear();
    if (!response.ok) return [];
    const body = (await response.json()) as { message?: { items?: CrossrefItem[] } };
    const candidates: FoundUrlCandidate[] = [];
    for (const item of body.message?.items ?? []) {
      const itemTitle = item.title?.[0] ?? "";
      const url = item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : undefined);
      if (!url || !titlesAgree(title, itemTitle)) continue;
      const safe = isSafeArticleUrl(url);
      if (!safe.ok) continue;
      candidates.push({ title: itemTitle, url: safe.url, via: "crossref" });
    }
    return candidates;
  } catch {
    clear();
    return [];
  }
}

/**
 * Tries to find a public URL for a citation that has none.
 * Books → Open Library first; other kinds → Crossref. Returns up to a few
 * title-matched candidates; `status: "found"` when at least one survives.
 */
export async function findCitationUrl(
  citation: Pick<CitationRecord, "id" | "title" | "year" | "sourceKind" | "url">,
  options: { fetch?: AuditFetcher; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<FoundUrlResult> {
  if (citation.url?.trim()) {
    return { citationId: citation.id, status: "skipped", error: "Citation already has a URL." };
  }
  if (!citation.title.trim()) {
    return { citationId: citation.id, status: "skipped", error: "No title to search." };
  }
  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  try {
    const candidates =
      citation.sourceKind === "book"
        ? await searchOpenLibrary(citation, fetcher, timeoutMs, options.signal)
        : await searchCrossref(citation, fetcher, timeoutMs, options.signal);
    if (candidates.length === 0) {
      return { citationId: citation.id, status: "not_found" };
    }
    return {
      citationId: citation.id,
      status: "found",
      url: candidates[0]!.url,
      via: candidates[0]!.via,
      candidates,
    };
  } catch (error) {
    return {
      citationId: citation.id,
      status: "error",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
