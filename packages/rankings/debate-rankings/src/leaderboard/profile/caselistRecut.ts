/**
 * @fileoverview "Recut" for a caselist cite: gets the cite's source article
 * through the site's own server (never the third-party page from the browser,
 * which CORS would block and which would skip the server's SSRF gate) and
 * rebuilds the full quote from it with `recutQuote`.
 *
 * Sources, in order, until one contains every visible segment of the quote:
 *
 * 1. the cite's own URL — `GET /api/reference-article?url=…`, which has
 *    QwkSearch extract the page server side;
 * 2. a QwkSearch quick search for the cite — the same endpoint without a
 *    `url`, given author, year, publication and the quote's first words
 *    (`/api/agent/search` behind it, hits verified against the cite);
 * 3. the top unconfirmed search hits the previous step listed, each read
 *    through the same endpoint's `url` mode.
 *
 * Only text that exists in a fetched source is ever returned; when nothing
 * contains the quote the outcome says so, with whatever partial match and
 * candidate links were found. Network failures are reported, never thrown.
 *
 * @module leaderboard/profile/caselistRecut
 */

import type { ParsedCite } from "@debate-ai/card-parser/src/extractors/caselist-cites"
import { htmlToPlainText, recutQuote, type RecutResult } from "@debate-ai/card-parser/src/extractors/quote-recut"

/** Where the recut text came from. */
export interface RecutSource {
  url: string
  via: "url" | "search"
  title?: string
}

/** A search hit offered as a link when no source could be confirmed. */
export interface RecutCandidate {
  title: string
  url: string
}

export type RecutOutcome =
  | { status: "success"; result: RecutResult; source: RecutSource }
  | {
      status: "partial"
      result: RecutResult
      source: RecutSource
      candidates: RecutCandidate[]
      reason: string
    }
  | { status: "not_found"; reason: string; candidates: RecutCandidate[]; tried: string[] }
  | { status: "error"; error: string }

/** What a card shows for one cite's recut, `idle` until the button is pressed. */
export type RecutState =
  | { status: "idle" }
  | { status: "loading"; step: string }
  | RecutOutcome

export interface RecutOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  /** Called with a short description before each source is tried. */
  onStep?: (step: string) => void
  /** Search hits tried after the cite's own URL and the first search (default 3). */
  maxCandidates?: number
}

const ENDPOINT = "/api/reference-article"
const WORDS_IN_QUERY = 14

interface FoundArticle {
  status: "found"
  via: "url" | "search"
  url: string
  article: { html: string; title?: string }
}

interface NotFound {
  status: "not_found"
  candidates?: Array<{ title?: string; url?: string }>
  urlFailed?: { url: string; reason: string }
}

type ArticleReply = FoundArticle | NotFound

const clip = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max)

/** The `/api/reference-article` query that looks the cite up by what it says, without its URL. */
export function citeSearchParams(cite: ParsedCite): URLSearchParams {
  const params = new URLSearchParams()
  const authors = clip(cite.authorFull || cite.authors, 150)
  if (authors) params.set("authors", authors)
  if (cite.year && /^\d{4}$/.test(cite.year)) params.set("year", cite.year)
  if (cite.source) params.set("publication", clip(cite.source, 200))
  const lead = (cite.quote.segments[0] ?? "").split(/\s+/).slice(0, WORDS_IN_QUERY).join(" ")
  params.set("citation", clip(`${cite.authorFull || cite.authors} ${cite.year ?? cite.shortYear} ${lead}`, 800))
  return params
}

/** The quote's lead-in, used as the visible description of the search. */
export function citeSearchSummary(cite: ParsedCite): string {
  return citeSearchParams(cite).get("citation") ?? ""
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function readArticle(
  fetchImpl: typeof fetch,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<ArticleReply> {
  const response = await fetchImpl(`${ENDPOINT}?${params.toString()}`, { signal, headers: { Accept: "application/json" } })
  const body = (await response.json().catch(() => ({}))) as Partial<ArticleReply> & { error?: string }
  if (!response.ok) throw new Error(body.error || `The article service answered HTTP ${response.status}.`)
  if (body.status === "found" && body.article && typeof body.article.html === "string") return body as FoundArticle
  return { status: "not_found", candidates: (body as NotFound).candidates, urlFailed: (body as NotFound).urlFailed }
}

const located = (result: RecutResult) => result.segments.filter((segment) => segment.found).length

function better(a: { result: RecutResult } | null, b: { result: RecutResult }): boolean {
  if (!a) return located(b.result) > 0
  return located(b.result) > located(a.result) || (located(b.result) === located(a.result) && b.result.confidence > a.result.confidence)
}

/**
 * Rebuilds the cite's full quote from its source; see the module note for the
 * order sources are tried in. Never throws.
 */
export async function recutCite(cite: ParsedCite, options: RecutOptions = {}): Promise<RecutOutcome> {
  const { fetchImpl = fetch, signal, onStep, maxCandidates = 3 } = options
  if (cite.quote.segments.length === 0) {
    return { status: "not_found", reason: "This cite has no quote text to recut.", candidates: [], tried: [] }
  }

  const tried: string[] = []
  const reasons: string[] = []
  let requests = 0
  let failures = 0
  let lastError = ""
  let best: { result: RecutResult; source: RecutSource } | null = null
  const candidates: RecutCandidate[] = []

  const attempt = async (params: URLSearchParams, via?: RecutSource["via"]): Promise<{ result: RecutResult; source: RecutSource } | null> => {
    requests++
    let reply: ArticleReply
    try {
      reply = await readArticle(fetchImpl, params, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      failures++
      lastError = message(error)
      return null
    }
    if (reply.status !== "found") {
      if (reply.urlFailed?.reason) reasons.push(`${reply.urlFailed.url}: ${reply.urlFailed.reason}`)
      for (const hit of reply.candidates ?? []) {
        if (hit.url && !candidates.some((known) => known.url === hit.url)) candidates.push({ title: hit.title?.trim() || hit.url, url: hit.url })
      }
      return null
    }
    tried.push(reply.url)
    const result = recutQuote(htmlToPlainText(reply.article.html), cite.quote.parts)
    return { result, source: { url: reply.url, via: via ?? reply.via, title: reply.article.title } }
  }

  try {
    if (cite.url) {
      onStep?.("Reading the cited link…")
      const found = await attempt(new URLSearchParams({ url: cite.url }))
      if (found?.result.status === "matched") return { status: "success", ...found }
      if (found && better(best, found)) best = found
      if (!found) reasons.push(`The cited link could not be read (${cite.url}).`)
      else reasons.push(`The cited link was read but does not contain the quote${located(found.result) ? " in full" : ""}.`)
    }

    onStep?.("Searching QwkSearch for the cite…")
    const searched = await attempt(citeSearchParams(cite))
    if (searched?.result.status === "matched") return { status: "success", ...searched }
    if (searched) {
      if (better(best, searched)) best = searched
      reasons.push("A search result was read but does not contain the quote.")
    }

    const next = candidates.filter((hit) => !tried.includes(hit.url) && hit.url !== cite.url).slice(0, maxCandidates)
    for (const hit of next) {
      onStep?.(`Trying ${hostOf(hit.url)}…`)
      const found = await attempt(new URLSearchParams({ url: hit.url }), "search")
      if (found?.result.status === "matched") return { status: "success", ...found }
      if (found && better(best, found)) best = found
    }
  } catch (error) {
    if (signal?.aborted) return { status: "error", error: "Cancelled." }
    return { status: "error", error: message(error) }
  }

  if (requests > 0 && failures === requests) {
    return { status: "error", error: lastError || "The article service did not answer." }
  }
  const reason = reasons.length ? reasons.join(" ") : "No page containing the quote was found."
  if (best) return { status: "partial", ...best, candidates, reason }
  return { status: "not_found", reason, candidates, tried }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

const MAX_CONCURRENT = 2
let active = 0
const waiting: Array<() => void> = []

/** Runs `task` once fewer than two recuts are in flight, so "Recut all" does not flood the article service. */
export async function runLimited<T>(task: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve))
  active++
  try {
    return await task()
  } finally {
    active--
    waiting.shift()?.()
  }
}
