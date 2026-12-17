/**
 * @fileoverview Cite permalink slugs: `/cite/{name}{year}{source?}`.
 *
 * Examples: `Brooks23nytimes`, `davidson4`. The year is flexible (1–4 digits);
 * the source tail is optional and uses {@link resolveSourceSlug}. Resolving a
 * slug back to a card tolerates spelling variants on the author and source.
 *
 * @module lib/cite-slug
 */

import { parseCaselistCites } from "@debate-ai/card-parser/src/extractors/caselist-cites"

import { extractAuthor, extractYear, structureCardCite } from "./card-content"
import { findCardSourceUrl } from "./card-source-url"
import {
  normalizeSourceSlugToken,
  resolveSourceSlug,
  sourceTokensMatch,
} from "./source-slug"

/** Path prefix for cite permalinks (no trailing slash). */
export const CITE_PATH_PREFIX = "/cite"

/** Pieces of a `/cite/{slug}` permalink. */
export interface CiteSlugParts {
  /** First-author last name as written in the slug (letters only). */
  name: string
  /** Year digits from the slug (1–4; often two). */
  year: string
  /** Optional outlet slug (`nytimes`), empty when omitted. */
  source: string
}

/** Minimal card fields needed to build or match a cite slug. */
export interface CiteSlugCard {
  cite?: string | null
  cite_short?: string | null
  year?: string | number | null
  sourceUrl?: string | null
  html?: string | null
}

/**
 * Parses a cite slug into name / year / optional source.
 *
 * @param slug - Path segment after `/cite/`, e.g. `Brooks23nytimes`.
 * @returns The parts, or `null` when the shape is not `name + year + source?`.
 */
export function parseCiteSlug(slug: string | null | undefined): CiteSlugParts | null {
  const trimmed = String(slug ?? "").trim()
  if (!trimmed) return null
  const match = /^([A-Za-z]+)(\d{1,4})([A-Za-z]*)$/.exec(trimmed)
  if (!match) return null
  return {
    name: match[1]!,
    year: match[2]!,
    source: match[3] ?? "",
  }
}

/**
 * Builds a cite slug from already-split parts.
 *
 * @param parts - Author last name, year digits, optional source slug.
 * @returns Compact slug such as `Brooks23nytimes`, or `""` when incomplete.
 */
export function buildCiteSlug(parts: {
  name: string
  year: string | number
  source?: string | null
}): string {
  const name = String(parts.name ?? "").replace(/[^A-Za-z]/g, "")
  const yearDigits = String(parts.year ?? "").replace(/\D/g, "")
  if (!name || !yearDigits) return ""
  const source = normalizeSourceSlugToken(parts.source)
  return `${name}${yearDigits}${source}`
}

/**
 * First-author last name for a slug: surname before "et al." / "and …".
 *
 * @param authors - Structured authors line (`Brooks` / `Blum et al.`).
 */
export function firstAuthorLastName(authors: string | null | undefined): string {
  const raw = String(authors ?? "").trim()
  if (!raw) return ""
  const beforeJoin = raw.split(/\s+(?:et\s+al\.?|and|&)(?:\s+|$)/i)[0]?.trim() ?? raw
  // "John Brooks" → Brooks; "Brooks" → Brooks; "van Dijk" → keep compound
  const tokens = beforeJoin.split(/[\s,]+/).filter(Boolean)
  if (tokens.length === 0) return ""
  const particles = new Set(["van", "von", "de", "da", "di", "del", "der", "la", "le", "st", "ste"])
  if (tokens.length >= 2 && particles.has(tokens[tokens.length - 2]!.toLowerCase())) {
    return `${tokens[tokens.length - 2]}${tokens[tokens.length - 1]}`.replace(/[^A-Za-z]/g, "")
  }
  return tokens[tokens.length - 1]!.replace(/[^A-Za-z]/g, "")
}

/**
 * Builds a cite slug from a search result / card record.
 *
 * Prefers the citation year (not the caselist season year) and the source URL
 * / cite outlet when present.
 *
 * @param card - Card fields from search.
 * @returns Slug such as `Brooks23nytimes`, or `null` when name/year missing.
 */
export function buildCiteSlugFromCard(card: CiteSlugCard): string | null {
  const structured = structureCardCite(
    card.cite ?? undefined,
    card.cite_short ?? undefined,
    card.year,
  )
  const name =
    firstAuthorLastName(structured.authors) ||
    firstAuthorLastName(extractAuthor(card.cite_short ?? card.cite ?? ""))
  const year =
    structured.yearTick ||
    extractYear(card.cite_short, card.cite) ||
    extractYear(card.year)
  if (!name || !year) return null
  const url = findCardSourceUrl(card) ?? structured.url ?? null
  const parsedSource = parseCaselistCites(card.cite ?? card.cite_short ?? "").cites[0]?.source
  const source = resolveSourceSlug({ url, source: parsedSource })
  const slug = buildCiteSlug({ name, year, source })
  return slug || null
}

/**
 * Builds the pathname for a cite permalink.
 *
 * @param slug - Compact cite slug (no leading slash).
 */
export function buildCiteHref(slug: string): string {
  const clean = String(slug ?? "").replace(/^\/+|\/+$/g, "")
  return clean ? `${CITE_PATH_PREFIX}/${clean}` : CITE_PATH_PREFIX
}

/**
 * Reads a `/cite/{slug}` pathname into parts.
 *
 * @param pathname - `window.location.pathname` or a route path.
 */
export function readCiteSlugFromPath(pathname: string | null | undefined): CiteSlugParts | null {
  const path = String(pathname ?? "").split(/[?#]/)[0] ?? ""
  const match = /^\/cite\/([^/]+)\/?$/i.exec(path)
  if (!match) return null
  try {
    return parseCiteSlug(decodeURIComponent(match[1]!))
  } catch {
    return parseCiteSlug(match[1])
  }
}

/**
 * Letters-only fold for flexible author matching.
 *
 * @param value - Author name or slug name.
 */
export function normalizeAuthorToken(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]+/g, "")
}

/**
 * Flexible author match: exact, prefix, or one edit for short typos.
 *
 * @param slugName - Name from the cite slug.
 * @param cardAuthor - Authors line or cite_short from the card.
 */
export function authorTokensMatch(
  slugName: string | null | undefined,
  cardAuthor: string | null | undefined,
): boolean {
  const wanted = normalizeAuthorToken(slugName)
  if (!wanted) return false
  const author = String(cardAuthor ?? "")
  const candidates = [
    normalizeAuthorToken(firstAuthorLastName(author)),
    normalizeAuthorToken(extractAuthor(author)),
    normalizeAuthorToken(author),
  ].filter(Boolean)
  for (const got of candidates) {
    if (got === wanted) return true
    if (got.startsWith(wanted) || wanted.startsWith(got)) return true
    if (Math.min(got.length, wanted.length) >= 4 && editDistanceAtMostOne(got, wanted)) {
      return true
    }
  }
  return false
}

/** True when `a` and `b` differ by at most one insertion/deletion/substitution. */
function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true
  const longer = a.length >= b.length ? a : b
  const shorter = a.length >= b.length ? b : a
  if (longer.length - shorter.length > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < longer.length && j < shorter.length) {
    if (longer[i] === shorter[j]) {
      i += 1
      j += 1
      continue
    }
    edits += 1
    if (edits > 1) return false
    if (longer.length === shorter.length) {
      i += 1
      j += 1
    } else {
      i += 1
    }
  }
  if (i < longer.length || j < shorter.length) edits += 1
  return edits <= 1
}

/**
 * Flexible year match: slug digits may be a prefix/suffix of the card year.
 *
 * `23` matches `2023` / `23`; `4` matches `14` / `24` / `2024` (suffix).
 *
 * @param slugYear - Year digits from the slug.
 * @param cardYear - Card citation year tick or indexed year.
 */
export function yearTokensMatch(
  slugYear: string | null | undefined,
  cardYear: string | number | null | undefined,
): boolean {
  const wanted = String(slugYear ?? "").replace(/\D/g, "")
  if (!wanted) return true
  const tick = extractYear(cardYear) || String(cardYear ?? "").replace(/\D/g, "")
  if (!tick) return false
  const full = tick.length === 2 ? `20${tick}` : tick
  return (
    tick === wanted ||
    full === wanted ||
    tick.endsWith(wanted) ||
    full.endsWith(wanted) ||
    tick.startsWith(wanted) ||
    full.startsWith(wanted)
  )
}

/**
 * Scores how well a card matches cite-slug parts (higher is better).
 *
 * @returns A non-negative score, or `-1` when the card cannot match.
 */
export function citeSlugMatchScore(parts: CiteSlugParts, card: CiteSlugCard): number {
  const structured = structureCardCite(
    card.cite ?? undefined,
    card.cite_short ?? undefined,
    card.year,
  )
  const authorLine = structured.authors || card.cite_short || card.cite || ""
  if (!authorTokensMatch(parts.name, authorLine)) return -1

  const cardYear = structured.yearTick || extractYear(card.cite_short, card.cite, card.year)
  if (!yearTokensMatch(parts.year, cardYear)) return -1

  const url = findCardSourceUrl(card) ?? structured.url ?? null
  const cardSource = resolveSourceSlug({ url, source: structured.citation })
  if (!sourceTokensMatch(parts.source, cardSource) && parts.source) {
    // Also try matching against free-text citation when URL slug differs.
    if (!sourceTokensMatch(parts.source, structured.citation)) return -1
  }

  let score = 10
  const gotName = normalizeAuthorToken(firstAuthorLastName(authorLine))
  const wantName = normalizeAuthorToken(parts.name)
  if (gotName === wantName) score += 5
  if (cardYear === parts.year || cardYear === parts.year.slice(-2)) score += 3
  if (parts.source && sourceTokensMatch(parts.source, cardSource)) score += 4
  return score
}

/**
 * Picks the best card for a cite slug from a result list.
 *
 * @param parts - Parsed slug parts.
 * @param cards - Search results to scan.
 */
export function findBestCiteMatch<T extends CiteSlugCard>(
  parts: CiteSlugParts,
  cards: readonly T[],
): T | null {
  let best: T | null = null
  let bestScore = -1
  for (const card of cards) {
    const score = citeSlugMatchScore(parts, card)
    if (score > bestScore) {
      best = card
      bestScore = score
    }
  }
  return bestScore >= 0 ? best : null
}

/**
 * Syncs the address bar to a cite permalink without a Next navigation.
 *
 * Uses `history.pushState` so selecting a card does not remount the search
 * UI. Popstate handling belongs to the search hook.
 *
 * @param slug - Cite slug to show, or `null` to return to `/research/cards`.
 * @param mode - `push` for a new history entry, `replace` to overwrite.
 */
export function syncCitePath(
  slug: string | null,
  mode: "push" | "replace" = "push",
): void {
  if (typeof window === "undefined") return
  const href = slug ? buildCiteHref(slug) : "/research/cards"
  if (window.location.pathname === href.split("?")[0]) return
  const url = new URL(href, window.location.origin)
  // Keep existing search params only when leaving cite back to cards with none.
  if (!slug && window.location.search) {
    url.search = window.location.search
  }
  const target = `${url.pathname}${url.search}${url.hash}`
  if (mode === "replace") window.history.replaceState(window.history.state, "", target)
  else window.history.pushState(window.history.state, "", target)
}
