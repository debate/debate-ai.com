/**
 * @fileoverview The QwkSearch HTTP API as this app uses it: quick search
 * (`GET /api/agent/search`) and server-side page extraction
 * (`GET /api/doc/article`, extract-webpage, cached on QwkSearch's side).
 *
 * Used by the admin "Original sources" run (`lib/admin/card-source-extraction.ts`)
 * and by the reference-article lookup (`lib/reference-article/resolve.ts`).
 *
 * Transient failures (network drops, 502/503/504) are retried once with a short
 * backoff; timeouts and other HTTP errors are not, so a dead endpoint still
 * fails fast within the caller's budget.
 *
 * @module lib/qwksearch/api-client
 */

/** Each QwkSearch request is given up after this long, unless the caller asks for less. */
export const QWKSEARCH_TIMEOUT_MS = 25_000;

/** Extra attempts after the first try for transient failures. */
export const QWKSEARCH_TRANSIENT_RETRIES = 1;

/** Backoff before the retry, in ms. */
export const QWKSEARCH_RETRY_DELAY_MS = 400;

/** What callers need from QwkSearch; routes pass the live one, tests a stub. */
export interface QwkSearchClient {
  search(query: string, options?: QwkRequestOptions): Promise<Array<{ title?: string; url?: string; content?: string }>>;
  article(url: string, options?: QwkRequestOptions): Promise<ExtractedArticle | null>;
}

export interface QwkRequestOptions {
  /** Give up after this many milliseconds (at most {@link QWKSEARCH_TIMEOUT_MS}). */
  timeoutMs?: number;
}

export interface ExtractedArticle {
  url: string;
  html: string;
  title?: string;
  author?: string;
  date?: string;
  source?: string;
  cite?: string;
}

function isTransientHttpStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status === 502 || status === 503 || status === 504;
}

function isTimeoutError(error: unknown): boolean {
  return (error as Error)?.name === "AbortError" || /timed out/i.test(String((error as Error)?.message ?? error));
}

function isTransientError(error: unknown): boolean {
  if (isTimeoutError(error)) return false;
  const message = String((error as Error)?.message ?? error);
  return /HTTP (408|425|429|502|503|504)\b/i.test(message) || /Failed to fetch|network|ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed/i.test(message);
}

async function getJsonOnce(fetchImpl: typeof fetch, url: string, apiKey: string | undefined, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = new Error(`QwkSearch answered HTTP ${response.status}`);
      ;(error as Error & { status?: number }).status = response.status
      throw error;
    }
    return await response.json();
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw new Error(`QwkSearch timed out after ${timeoutMs}ms`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function getJson(fetchImpl: typeof fetch, url: string, apiKey?: string, requested?: number): Promise<unknown> {
  const timeoutMs = Math.max(1, Math.min(QWKSEARCH_TIMEOUT_MS, requested ?? QWKSEARCH_TIMEOUT_MS));
  let lastError: unknown;
  for (let attempt = 0; attempt <= QWKSEARCH_TRANSIENT_RETRIES; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, QWKSEARCH_RETRY_DELAY_MS * attempt));
    try {
      return await getJsonOnce(fetchImpl, url, apiKey, timeoutMs);
    } catch (error) {
      lastError = error;
      const status = (error as Error & { status?: number }).status;
      const retryable = typeof status === "number" ? isTransientHttpStatus(status) : isTransientError(error);
      if (!retryable || attempt === QWKSEARCH_TRANSIENT_RETRIES) throw error;
    }
  }
  throw lastError;
}

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

function searchHits(data: unknown): Array<{ title?: string; url?: string; content?: string }> {
  const root = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  if (!root) return [];
  const raw = [root.results, root.organic, root.items].find((value) => Array.isArray(value));
  if (!Array.isArray(raw)) return [];
  return raw.filter((hit): hit is { title?: string; url?: string; content?: string } => !!hit && typeof hit === "object");
}

/** The QwkSearch API over HTTP: `/api/agent/search` and `/api/doc/article`. */
export function qwkSearchClient(
  origin: string,
  { apiKey, fetchImpl = fetch }: { apiKey?: string; fetchImpl?: typeof fetch } = {},
): QwkSearchClient {
  const base = origin.replace(/\/+$/, "");
  return {
    async search(query, options) {
      const trimmed = query.trim();
      if (!trimmed) return [];
      const data = await getJson(fetchImpl, `${base}/api/agent/search?q=${encodeURIComponent(trimmed)}`, apiKey, options?.timeoutMs);
      return searchHits(data);
    },
    async article(url, options) {
      const data = (await getJson(fetchImpl, `${base}/api/doc/article?url=${encodeURIComponent(url)}`, apiKey, options?.timeoutMs)) as {
        article?: Record<string, unknown>;
      };
      const article = data?.article;
      if (!article || article.error || typeof article.html !== "string" || !article.html.trim()) return null;
      return {
        url: str(article.url) ?? url,
        html: article.html,
        title: str(article.title),
        author: str(article.author),
        date: str(article.date),
        source: str(article.source),
        cite: str(article.cite),
      };
    },
  };
}
