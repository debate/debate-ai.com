/**
 * @fileoverview Loads `/source/{slug}` browse pages from `debate_cards`.
 *
 * Outlet pages (`/source/nytimes`) and type aggregations (`/source/journals`,
 * `/source/books`) share the same card-search filters, then project the most
 * read cards. Journal aggregations also roll up distinct journal hosts so the
 * page can list top journals beside the cards.
 *
 * The previous `LIKE '%slug%'` select scanned every card (D1 insights: 583
 * executions, 99M rows read, ~6 s average). The filter now MATCHes the FTS
 * index and SEARCHEs `idx_debate_cards_source_url` by prefix, wrapped so the
 * `ORDER BY duplicate_count` cannot turn that back into a table scan. The page
 * reads only the columns it renders, caches the result, and shares one load
 * between `generateMetadata` and the page. Overload is not retried: D1
 * overload means fewer statements, not more.
 *
 * @module lib/search/source-browse
 */

import { cache } from "react"
import { desc } from "drizzle-orm"
import {
  buildSourceBrowseHref,
  classifyCardSource,
  featuredSourceBrowseLinks,
  resolveSourceBrowseTarget,
  type SourceBrowseTarget,
} from "@debate-ai/research-evidence/src/lib/card-source-browse"
import { buildCardsSearchHref } from "@debate-ai/research-evidence/src/lib/search-query"
import { getCorpusDBFromContext, markSourceBrowseBusy } from "@/lib/database/context"
import { debateCards } from "@/lib/database/schema"
import { isD1Overloaded } from "@/lib/database/errors"
import { isD1Timeout, withD1Timeout } from "@/lib/database/d1-retry"
import { cardFtsState } from "@/lib/search/card-fts"
import {
  buildCardSearchWhere,
  mapDebateCardToSearchResult,
} from "@/lib/search/debate-card-search"

/** How many cards a source browse page shows. */
export const SOURCE_BROWSE_CARD_LIMIT = 40

/** How many journal chips a `/source/journals` page lists. */
export const SOURCE_BROWSE_JOURNAL_LIMIT = 24

/** Fresh isolate cache for a browse page. */
const SOURCE_BROWSE_TTL_MS = 5 * 60 * 1000
/** How long a cached page may still be served after D1 answers overloaded. */
const SOURCE_BROWSE_STALE_MS = 30 * 60 * 1000

const browseCache = new Map<string, { at: number; page: SourceBrowsePage }>()

/** One card row on a source browse page. */
export interface SourceBrowseCard {
  id: number
  tag: string
  cite: string
  citeShort: string
  summary: string
  year: string
  readCount: number
  sourceUrl?: string
  sourceType?: string
  sourceOutlet?: string
  cardsSearchHref: string
}

/** A journal (or journal-like host) rolled up for the journals page. */
export interface SourceBrowseJournal {
  slug: string
  label: string
  host: string | null
  cardCount: number
  href: string
}

/** Payload for `/source/{slug}`. */
export interface SourceBrowsePage {
  target: SourceBrowseTarget
  cards: SourceBrowseCard[]
  journals: SourceBrowseJournal[]
  total: number
}

function toBrowseCard(
  result: ReturnType<typeof mapDebateCardToSearchResult>,
  target: SourceBrowseTarget,
): SourceBrowseCard {
  const cardsSearchHref =
    target.kind === "type"
      ? buildCardsSearchHref({ sourceType: target.sourceType })
      : buildCardsSearchHref({ source: target.slug })
  return {
    id: Number(result.id),
    tag: result.tag || "",
    cite: result.cite || "",
    citeShort: result.cite_short || "",
    summary: result.summary || "",
    year: result.year || "",
    readCount: Number(result.readCount) || 0,
    ...(result.sourceUrl ? { sourceUrl: result.sourceUrl } : {}),
    ...(result.sourceType ? { sourceType: result.sourceType } : {}),
    ...(result.sourceOutlet ? { sourceOutlet: result.sourceOutlet } : {}),
    cardsSearchHref,
  }
}

function journalRollup(
  rows: Array<{ sourceUrl?: string | null; cite?: string | null; fullcite?: string | null }>,
): SourceBrowseJournal[] {
  const bySlug = new Map<string, SourceBrowseJournal>()
  for (const row of rows) {
    const classified = classifyCardSource(row)
    if (classified.sourceType !== "journals") continue
    const slug = classified.sourceOutlet || (classified.host ? classified.host.replace(/\./g, "") : "")
    if (!slug) continue
    const existing = bySlug.get(slug)
    if (existing) {
      existing.cardCount += 1
      continue
    }
    bySlug.set(slug, {
      slug,
      label: classified.label,
      host: classified.host,
      cardCount: 1,
      href: buildSourceBrowseHref(slug),
    })
  }
  return [...bySlug.values()]
    .sort((a, b) => b.cardCount - a.cardCount || a.label.localeCompare(b.label))
    .slice(0, SOURCE_BROWSE_JOURNAL_LIMIT)
}

function cachedPage(slug: string, maxAgeMs: number): SourceBrowsePage | undefined {
  const hit = browseCache.get(slug)
  if (!hit || Date.now() - hit.at >= maxAgeMs) return undefined
  return hit.page
}

/** Per-attempt budget for the browse select and the FTS state probe. */
const SOURCE_BROWSE_TIMEOUT_MS = 4000

/**
 * D1 refused the browse read (overloaded) or the statement ran past its
 * budget. Both are answered as 503 busy; neither is retried.
 */
export function isSourceBrowseUnavailable(error: unknown): boolean {
  return isD1Overloaded(error) || isD1Timeout(error)
}

/**
 * Loads the browse page for a source slug, or `null` when the slug is empty.
 *
 * Wrapped in React `cache()` so `generateMetadata` and the page share one D1
 * read instead of issuing the same select twice.
 */
export const loadSourceBrowsePage = cache(async (slug: string): Promise<SourceBrowsePage | null> => {
  const target = resolveSourceBrowseTarget(slug)
  if (!target) return null

  const fresh = cachedPage(target.slug, SOURCE_BROWSE_TTL_MS)
  if (fresh) return fresh

  const db = await getCorpusDBFromContext()

  const where =
    target.kind === "type"
      ? buildCardSearchWhere({ sourceType: target.sourceType })
      : buildCardSearchWhere({ source: target.slug })

  // Pull a wider window for journal rollups so host chips reflect more than
  // the visible card list; the page still only renders the top cards.
  const fetchLimit =
    target.kind === "type" && target.sourceType === "journals"
      ? Math.max(SOURCE_BROWSE_CARD_LIMIT * 3, 120)
      : SOURCE_BROWSE_CARD_LIMIT

  try {
    // The cite half of the source filter MATCHes this table. Creating it on
    // every miss would send DDL to the primary; cardFtsState only creates it
    // when the table is absent.
    await withD1Timeout(cardFtsState(db), SOURCE_BROWSE_TIMEOUT_MS, "source browse fts")

    const rows = (await withD1Timeout(
      db
        .select({
          id: debateCards.id,
          tag: debateCards.tag,
          cite: debateCards.cite,
          fullcite: debateCards.fullcite,
          summary: debateCards.summary,
          year: debateCards.year,
          duplicateCount: debateCards.duplicateCount,
          sourceUrl: debateCards.sourceUrl,
        })
        .from(debateCards)
        .where(where)
        .orderBy(desc(debateCards.duplicateCount), desc(debateCards.id))
        .limit(fetchLimit),
      SOURCE_BROWSE_TIMEOUT_MS,
      "source browse",
    )) as Array<{
      id: number
      tag: string | null
      cite: string | null
      fullcite: string | null
      summary: string | null
      year: number | null
      duplicateCount: number | null
      sourceUrl: string | null
    }>

    const mapped = rows.map(mapDebateCardToSearchResult)
    const cards = mapped.slice(0, SOURCE_BROWSE_CARD_LIMIT).map((result) => toBrowseCard(result, target))
    const journals =
      target.kind === "type" && target.sourceType === "journals" ? journalRollup(rows) : []

    const page: SourceBrowsePage = {
      target,
      cards,
      journals,
      total: cards.length,
    }
    browseCache.set(target.slug, { at: Date.now(), page })
    return page
  } catch (error) {
    if (isSourceBrowseUnavailable(error)) {
      const stale = cachedPage(target.slug, SOURCE_BROWSE_STALE_MS)
      if (stale) return stale
      markSourceBrowseBusy()
    }
    throw error
  }
})

/** Featured links for the `/source` index. */
export function listFeaturedSourceLinks() {
  return featuredSourceBrowseLinks()
}

/** Test helper: drop the isolate cache between cases. */
export function resetSourceBrowseCache(): void {
  browseCache.clear()
}
