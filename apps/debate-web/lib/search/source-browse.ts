/**
 * @fileoverview Loads `/source/{slug}` browse pages from `debate_cards`.
 *
 * Outlet pages (`/source/nytimes`) and type aggregations (`/source/journals`,
 * `/source/books`) share the same card-search filters, then project the most
 * read cards. Journal aggregations also roll up distinct journal hosts so the
 * page can list top journals beside the cards.
 *
 * @module lib/search/source-browse
 */

import { desc } from "drizzle-orm"
import {
  buildSourceBrowseHref,
  classifyCardSource,
  featuredSourceBrowseLinks,
  resolveSourceBrowseTarget,
  type SourceBrowseTarget,
} from "@debate-ai/research-evidence/src/lib/card-source-browse"
import { buildCardsSearchHref } from "@debate-ai/research-evidence/src/lib/search-query"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { debateCards } from "@/lib/database/schema"
import {
  buildCardSearchWhere,
  mapDebateCardToSearchResult,
} from "@/lib/search/debate-card-search"

/** How many cards a source browse page shows. */
export const SOURCE_BROWSE_CARD_LIMIT = 40

/** How many journal chips a `/source/journals` page lists. */
export const SOURCE_BROWSE_JOURNAL_LIMIT = 24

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

/**
 * Loads the browse page for a source slug, or `null` when the slug is empty.
 */
export async function loadSourceBrowsePage(slug: string): Promise<SourceBrowsePage | null> {
  const target = resolveSourceBrowseTarget(slug)
  if (!target) return null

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

  const rows = await db
    .select()
    .from(debateCards)
    .where(where)
    .orderBy(desc(debateCards.duplicateCount), desc(debateCards.id))
    .limit(fetchLimit)

  const mapped = (rows as Parameters<typeof mapDebateCardToSearchResult>[0][]).map(
    mapDebateCardToSearchResult,
  )
  const cards = mapped.slice(0, SOURCE_BROWSE_CARD_LIMIT).map((result) => toBrowseCard(result, target))
  const journals =
    target.kind === "type" && target.sourceType === "journals" ? journalRollup(rows) : []

  return {
    target,
    cards,
    journals,
    total: cards.length,
  }
}

/** Featured links for the `/source` index. */
export function listFeaturedSourceLinks() {
  return featuredSourceBrowseLinks()
}
