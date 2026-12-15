/**
 * @fileoverview Card-cutting automation: loads the Debate Card-Cutting
 * Standard, then drives qwksearch research (search → open → full-text
 * extraction) through the mandatory five-step workflow.
 *
 * Mirrors {@link analyzeQuotes}'s qwksearch-api-client pattern. Browser-safe:
 * no `node:*` imports. Callers that need disk I/O for the Master file stay
 * outside this module.
 *
 * @module analysis/card-cutting
 */

import * as ResearchAgent from "qwksearch-api-client"
import {
  buildCardCuttingAssignmentBrief,
  buildCardCuttingSystemPrompt,
  loadCardCuttingStandard,
  type CardCuttingAssignmentBrief,
  type CardCuttingAssignmentBriefInput,
  type CardCuttingWorkflowStepId,
} from "../prompts/debate-card-cutting-standard"

/** qwksearch API root; always pass explicitly so the client hits qwksearch.com. */
export const QWKSEARCH_API_BASE = "https://qwksearch.com/api"

/** Below this many characters of stripped text, extraction is treated as failed. */
const MIN_ARTICLE_TEXT = 20

/** A search hit before full-text extraction. */
export type CardCuttingSearchHit = {
  title: string
  url: string
  /** Search-result snippet — a lead only, never evidence to cut from. */
  snippet: string
  engine?: string
}

/** A candidate source after qwksearch full-text extraction. */
export type CardCuttingFullTextSource = {
  url: string
  title: string
  author?: string
  date?: string
  source?: string
  cite?: string
  /** Full article HTML from qwksearch `getArticle` / extract-webpage. */
  html: string
  /** Plain text derived from `html` for prompting and length checks. */
  text: string
  wordCount?: number
  /** The search snippet that led here (not a substitute for `text`). */
  searchSnippet?: string
}

export type ResearchCardCuttingSourcesOptions = {
  /** Max search hits to consider per query. */
  maxResultsPerQuery?: number
  /** Max URLs to open for full-text extraction across all queries. */
  maxFullTextExtracted?: number
  /** SearXNG category; science is the default for debate evidence. */
  category?: "general" | "news" | "science"
  /** Prefer recent results when the claim depends on current conditions. */
  recency?: "day" | "week" | "month" | "year"
  signal?: AbortSignal
  /** Override qwksearch API root (tests). */
  baseUrl?: string
  /**
   * Injectables for tests. Production uses `qwksearch-api-client`'s
   * `agentSearch` and `getArticle`.
   */
  searchFn?: typeof ResearchAgent.agentSearch
  getArticleFn?: typeof ResearchAgent.getArticle
}

export type CardCuttingResearchResult = {
  /** The Debate Card-Cutting Standard loaded at assignment start. */
  standard: string
  brief: CardCuttingAssignmentBrief
  /** Workflow step ids completed or in progress after this research pass. */
  completedSteps: CardCuttingWorkflowStepId[]
  currentStep: CardCuttingWorkflowStepId
  queries: string[]
  searchHits: CardCuttingSearchHit[]
  /** Sources with extracted full text — ready for drafting, not snippets. */
  fullTextSources: CardCuttingFullTextSource[]
  /** URLs that failed full-text extraction (skipped for cutting). */
  failedUrls: Array<{ url: string; reason: string }>
}

/**
 * Runs qwksearch meta-search for one or more queries and returns hits.
 * Snippets are leads only.
 */
export async function searchCardCuttingCandidates(
  queries: string[],
  options: ResearchCardCuttingSourcesOptions = {},
): Promise<CardCuttingSearchHit[]> {
  const {
    maxResultsPerQuery = 8,
    category = "science",
    recency,
    signal,
    baseUrl = QWKSEARCH_API_BASE,
    searchFn = ResearchAgent.agentSearch,
  } = options

  const cleaned = queries.map((q) => q.trim()).filter(Boolean)
  const hits: CardCuttingSearchHit[] = []
  const seen = new Set<string>()

  for (const q of cleaned) {
    const { data, error } = await searchFn({
      baseUrl,
      query: { q, cat: category, ...(recency ? { recency } : {}) },
      signal,
    })
    if (error) {
      const message =
        typeof error === "string" ? error : (error?.error ?? error?.message ?? "Search request failed")
      throw new Error(message)
    }

    const results = Array.isArray(data?.results) ? data.results : []
    for (const result of results.slice(0, maxResultsPerQuery)) {
      const url = typeof result?.url === "string" ? result.url.trim() : ""
      if (!url || seen.has(url)) continue
      seen.add(url)
      hits.push({
        title: typeof result?.title === "string" ? result.title : url,
        url,
        snippet: typeof result?.content === "string" ? result.content : "",
        engine: typeof result?.engine === "string" ? result.engine : undefined,
      })
    }
  }

  return hits
}

/**
 * Opens a URL through qwksearch and returns full-text article content.
 * Throws when the page yields no readable text.
 */
export async function extractCardCuttingFullText(
  url: string,
  options: Pick<ResearchCardCuttingSourcesOptions, "signal" | "baseUrl" | "getArticleFn"> = {},
): Promise<CardCuttingFullTextSource> {
  const { signal, baseUrl = QWKSEARCH_API_BASE, getArticleFn = ResearchAgent.getArticle } = options
  const { data, error } = await getArticleFn({
    baseUrl,
    query: { url },
    signal,
  })
  if (error) {
    const message =
      typeof error === "string" ? error : (error?.error ?? error?.message ?? "Article request failed")
    throw new Error(message)
  }

  const article = data?.article as
    | {
        html?: string
        title?: string
        url?: string
        author?: string
        date?: string
        source?: string
        cite?: string
        word_count?: number | string
        error?: unknown
      }
    | undefined

  const html = typeof article?.html === "string" ? article.html : ""
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
  if (!article || article.error || text.length < MIN_ARTICLE_TEXT) {
    throw new Error(`No readable article text was found at ${url}`)
  }

  const wordCountRaw = article.word_count
  const wordCount =
    typeof wordCountRaw === "number"
      ? wordCountRaw
      : typeof wordCountRaw === "string" && wordCountRaw.trim()
        ? Number(wordCountRaw)
        : undefined

  return {
    url: (typeof article.url === "string" && article.url) || url,
    title: typeof article.title === "string" && article.title ? article.title : url,
    author: typeof article.author === "string" ? article.author : undefined,
    date: typeof article.date === "string" ? article.date : undefined,
    source: typeof article.source === "string" ? article.source : undefined,
    cite: typeof article.cite === "string" ? article.cite : undefined,
    html,
    text,
    wordCount: Number.isFinite(wordCount) ? wordCount : undefined,
  }
}

/**
 * Search → open → full-text extraction for card cutting. Skips URLs that fail
 * extraction so the automation can hop to the next candidate.
 */
export async function researchCardCuttingSources(
  queries: string[],
  options: ResearchCardCuttingSourcesOptions = {},
): Promise<{
  searchHits: CardCuttingSearchHit[]
  fullTextSources: CardCuttingFullTextSource[]
  failedUrls: Array<{ url: string; reason: string }>
}> {
  const { maxFullTextExtracted = 6 } = options
  const searchHits = await searchCardCuttingCandidates(queries, options)
  const fullTextSources: CardCuttingFullTextSource[] = []
  const failedUrls: Array<{ url: string; reason: string }> = []

  for (const hit of searchHits) {
    if (fullTextSources.length >= maxFullTextExtracted) break
    try {
      const source = await extractCardCuttingFullText(hit.url, options)
      fullTextSources.push({ ...source, searchSnippet: hit.snippet })
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err)
      failedUrls.push({ url: hit.url, reason })
    }
  }

  return { searchHits, fullTextSources, failedUrls }
}

export type StartCardCuttingAssignmentInput = CardCuttingAssignmentBriefInput & {
  /** Search queries for qwksearch research (step 2). */
  researchQueries?: string[]
  research?: ResearchCardCuttingSourcesOptions
}

/**
 * Starts a card-cutting assignment: loads the Debate Card-Cutting Standard,
 * forms the task brief (step 1 / map), then runs qwksearch full-text research
 * (step 2) when queries are provided.
 *
 * Drafting, audit, and integrate/render remain caller-driven LLM/document
 * steps that must use {@link buildCardCuttingSystemPrompt} with the matching
 * `stepId` and the returned `fullTextSources` (never snippets alone).
 */
export async function startCardCuttingAssignment(
  input: StartCardCuttingAssignmentInput,
): Promise<CardCuttingResearchResult> {
  const standard = loadCardCuttingStandard()
  if (!standard.trim()) {
    throw new Error("Debate Card-Cutting Standard failed to load.")
  }

  const brief = buildCardCuttingAssignmentBrief(input)
  const queries = (input.researchQueries ?? []).map((q) => q.trim()).filter(Boolean)

  let searchHits: CardCuttingSearchHit[] = []
  let fullTextSources: CardCuttingFullTextSource[] = []
  let failedUrls: Array<{ url: string; reason: string }> = []
  let currentStep: CardCuttingWorkflowStepId = "map"
  const completedSteps: CardCuttingWorkflowStepId[] = ["map"]

  if (queries.length > 0) {
    currentStep = "research"
    const researched = await researchCardCuttingSources(queries, input.research)
    searchHits = researched.searchHits
    fullTextSources = researched.fullTextSources
    failedUrls = researched.failedUrls
    completedSteps.push("research")
  }

  return {
    standard,
    brief,
    completedSteps,
    currentStep,
    queries,
    searchHits,
    fullTextSources,
    failedUrls,
  }
}

/**
 * Builds the user prompt for the draft step: task brief plus full-text
 * sources (never snippets as the sole evidence body).
 */
export function buildCardCuttingDraftUserPrompt(options: {
  brief: CardCuttingAssignmentBrief
  fullTextSources: CardCuttingFullTextSource[]
  opposingArgument?: string
  existingMasterCards?: string
  maxSourceChars?: number
}): string {
  const { brief, fullTextSources, opposingArgument, existingMasterCards, maxSourceChars = 12_000 } = options
  const parts = [
    brief.text,
    "",
    "Draft complete debate cards that satisfy the Debate Card-Cutting Standard.",
    "Use only full-text sources below for evidence; search snippets are not evidence.",
    "Each card needs a claim and the source's reasoning/warrant.",
  ]

  if (opposingArgument?.trim()) {
    parts.push("", "=== OPPOSING ARGUMENT ===", opposingArgument.trim(), "=== END OPPOSING ARGUMENT ===")
  }
  if (existingMasterCards?.trim()) {
    parts.push("", "=== EXISTING MASTER-FILE CARDS (do not duplicate) ===", existingMasterCards.trim(), "=== END EXISTING ===")
  }

  if (fullTextSources.length === 0) {
    parts.push("", "No full-text sources were extracted. Do not invent evidence; request more research.")
  } else {
    parts.push("", "=== FULL-TEXT SOURCES ===")
    fullTextSources.forEach((source, index) => {
      const body = source.text.slice(0, maxSourceChars)
      const truncated = source.text.length > maxSourceChars ? "\n[…truncated for length…]" : ""
      const meta = [
        `--- Source ${index + 1} ---`,
        `Title: ${source.title}`,
        `URL: ${source.url}`,
        source.author ? `Author: ${source.author}` : null,
        source.date ? `Date: ${source.date}` : null,
        source.source ? `Publication: ${source.source}` : null,
        source.cite ? `Cite: ${source.cite}` : null,
        "Full text:",
        body + truncated,
      ].filter((line): line is string => line != null)
      parts.push("", ...meta)
    })
    parts.push("=== END FULL-TEXT SOURCES ===")
  }

  return parts.join("\n")
}

/**
 * Convenience: system prompt for a named workflow step after
 * {@link startCardCuttingAssignment}.
 */
export function buildCardCuttingStepSystemPrompt(
  stepId: CardCuttingWorkflowStepId,
  brief: CardCuttingAssignmentBrief,
): string {
  return buildCardCuttingSystemPrompt({ stepId, brief })
}
