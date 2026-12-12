/**
 * @fileoverview Builds the {@link SharedCitesActionsContext} for the MDX docs
 * menus on Shared Cites: cite permalink neighbours, breadcrumbs, and a Markdown
 * blob URL for Ask AI / Edit / Flow chart.
 */

import { cardFullMarkdown } from "./card-copy-format"
import { buildCiteHref, buildCiteSlugFromCard } from "./cite-slug"
import { CARDS_SEARCH_PATH } from "./search-query"
import type {
  SharedCitesActionsBreadcrumb,
  SharedCitesActionsCard,
  SharedCitesActionsContext,
  SharedCitesActionsNeighbour,
  SharedCitesOutlineItem,
} from "../components/card-viewer/shared-cites-page-tools"

/** Minimal result shape for neighbours / context. */
export type SharedCitesActionsResult = SharedCitesActionsCard & {
  page?: string
}

function neighbourOf(result: SharedCitesActionsResult | undefined): SharedCitesActionsNeighbour | undefined {
  if (!result) return undefined
  const slug = buildCiteSlugFromCard(result)
  const url = slug ? buildCiteHref(slug) : `${CARDS_SEARCH_PATH}?card=${result.id}`
  return { name: result.tag || result.cite_short || `Card ${result.id}`, url }
}

function cardFields(result: SharedCitesActionsResult): SharedCitesActionsCard {
  return {
    id: result.id,
    tag: result.tag,
    cite: result.cite,
    cite_short: result.cite_short,
    html: result.html,
    summary: result.summary,
    word_count: result.word_count,
    textLength: result.textLength,
    highlightLength: result.highlightLength,
    category: result.category,
    researchField: result.researchField,
    argBlock: result.argBlock,
    year: result.year,
    sourceUrl: result.sourceUrl,
  }
}

/** Breadcrumbs: category → research field → argument block → card tag. */
export function sharedCitesBreadcrumbs(card: SharedCitesActionsCard): SharedCitesActionsBreadcrumb[] {
  const crumbs: SharedCitesActionsBreadcrumb[] = []
  const push = (name: string, url?: string) => {
    if (!name.trim()) return
    crumbs.push({
      name: name.trim(),
      url,
      siblings: [{ name: name.trim(), url: url || CARDS_SEARCH_PATH, current: true }],
    })
  }
  push(card.category, `${CARDS_SEARCH_PATH}?category=${encodeURIComponent(card.category)}`)
  push(card.researchField)
  push(card.argBlock)
  const slug = buildCiteSlugFromCard(card)
  push(card.tag, slug ? buildCiteHref(slug) : undefined)
  return crumbs
}

/** Page key for Edit drafts and Flow chart storage. */
export function sharedCitesPageKey(card: SharedCitesActionsCard | null): string {
  if (!card) return CARDS_SEARCH_PATH
  const slug = buildCiteSlugFromCard(card)
  return slug ? buildCiteHref(slug) : `${CARDS_SEARCH_PATH}#card-${card.id}`
}

/** Markdown text the docs tools fetch (Ask AI, Edit, Flow chart). */
export function sharedCitesCardMarkdown(card: SharedCitesActionsCard): string {
  return cardFullMarkdown(card)
}

/**
 * Builds tools context for the selected card. `markdownUrl` is an object URL
 * the caller owns (create with `URL.createObjectURL`, revoke on change).
 */
export function buildSharedCitesActionsContext(options: {
  selectedResult: SharedCitesActionsResult | null
  searchResults?: ReadonlyArray<SharedCitesActionsResult>
  selectedIndex?: number
  markdownUrl: string | null
  /** Compiled MDX TOC from the fumadocs card viewer (optional). */
  outline?: SharedCitesOutlineItem[]
}): SharedCitesActionsContext {
  const {
    selectedResult,
    searchResults = [],
    selectedIndex = -1,
    markdownUrl,
    outline = [],
  } = options
  const previous = selectedIndex > 0 ? neighbourOf(searchResults[selectedIndex - 1]) : undefined
  const next =
    selectedIndex >= 0 && selectedIndex < searchResults.length - 1
      ? neighbourOf(searchResults[selectedIndex + 1])
      : undefined
  const card = selectedResult ? cardFields(selectedResult) : null
  return {
    card,
    pageKey: sharedCitesPageKey(card),
    markdownUrl,
    neighbours: { previous, next },
    breadcrumbs: card ? sharedCitesBreadcrumbs(card) : [],
    outline,
  }
}
