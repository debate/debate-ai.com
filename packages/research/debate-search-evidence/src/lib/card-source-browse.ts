/**
 * @fileoverview Classifies debate cards into browseable sources.
 *
 * Shared Cites cards carry a `sourceUrl` and free-text cite, but no outlet or
 * "journal vs book vs news" column. These helpers turn that into:
 *
 * - outlet slugs for pages like `/source/nytimes` and `/source/slate`
 * - aggregate source-type slugs for `/source/books` and `/source/journals`
 * - per-card flags (`sourceType`, `sourceOutlet`) the search UI and browse
 *   pages can filter and display
 *
 * Slug tokens share {@link ./source-slug} with `/cite/…` so `nytimes` means
 * the same thing on both routes. Pure and React-free so slug rules stay
 * unit-tested without the page.
 *
 * @module lib/card-source-browse
 */

import {
  canonicalizeSourceSlug,
  normalizeSourceSlugToken,
  sourceSlugFromHostname,
} from "./source-slug"

/** Medium a card's publication belongs to for `/source/{type}` aggregations. */
export type CardSourceType = "news" | "journals" | "books" | "other"

/** Aggregate slugs that list every card of a medium, not one outlet. */
export const SOURCE_TYPE_AGGREGATE_SLUGS = ["books", "journals", "news"] as const

export type SourceTypeAggregateSlug = (typeof SOURCE_TYPE_AGGREGATE_SLUGS)[number]

/** A known publication outlet with stable browse slug and match rules. */
export interface KnownOutlet {
  /** URL segment, e.g. `nytimes`. */
  slug: string
  /** Display name on the browse page. */
  label: string
  /** Medium used when the card has no stronger type signal. */
  type: Exclude<CardSourceType, "other">
  /** Hostnames (no `www.`) that map to this outlet. */
  domains: readonly string[]
  /** Cite-text fragments that map to this outlet when no URL is present. */
  citeAliases: readonly string[]
}

/**
 * Outlets with first-class `/source/{slug}` pages. Domains and cite aliases
 * are matched case-insensitively; the first hit wins.
 */
export const KNOWN_OUTLETS: readonly KnownOutlet[] = [
  {
    slug: "nytimes",
    label: "The New York Times",
    type: "news",
    domains: ["nytimes.com", "nyti.ms"],
    citeAliases: ["new york times", "ny times", "nytimes", "n.y. times"],
  },
  {
    slug: "slate",
    label: "Slate",
    type: "news",
    domains: ["slate.com"],
    citeAliases: ["slate magazine", "slate.com", " slate,"],
  },
  {
    slug: "washingtonpost",
    label: "The Washington Post",
    type: "news",
    domains: ["washingtonpost.com", "wapo.st"],
    citeAliases: ["washington post", "wash. post", "wapo"],
  },
  {
    slug: "wsj",
    label: "The Wall Street Journal",
    type: "news",
    domains: ["wsj.com", "wsj.net"],
    citeAliases: ["wall street journal", "wsj"],
  },
  {
    slug: "economist",
    label: "The Economist",
    type: "news",
    domains: ["economist.com"],
    citeAliases: ["the economist"],
  },
  {
    slug: "foreignaffairs",
    label: "Foreign Affairs",
    type: "news",
    domains: ["foreignaffairs.com"],
    citeAliases: ["foreign affairs"],
  },
  {
    slug: "atlantic",
    label: "The Atlantic",
    type: "news",
    domains: ["theatlantic.com"],
    citeAliases: ["the atlantic"],
  },
  {
    slug: "guardian",
    label: "The Guardian",
    type: "news",
    domains: ["theguardian.com", "guardian.co.uk"],
    citeAliases: ["the guardian"],
  },
  {
    slug: "reuters",
    label: "Reuters",
    type: "news",
    domains: ["reuters.com"],
    citeAliases: ["reuters"],
  },
  {
    slug: "apnews",
    label: "Associated Press",
    type: "news",
    domains: ["apnews.com", "ap.org"],
    citeAliases: ["associated press", "ap news"],
  },
  {
    slug: "cnn",
    label: "CNN",
    type: "news",
    domains: ["cnn.com"],
    citeAliases: ["cnn"],
  },
  {
    slug: "bbc",
    label: "BBC",
    type: "news",
    domains: ["bbc.com", "bbc.co.uk"],
    citeAliases: ["bbc news", "british broadcasting"],
  },
  {
    slug: "nature",
    label: "Nature",
    type: "journals",
    domains: ["nature.com"],
    citeAliases: ["nature journal"],
  },
  {
    slug: "science",
    label: "Science",
    type: "journals",
    domains: ["science.org", "sciencemag.org"],
    citeAliases: ["science magazine"],
  },
] as const

/** Host fragments that mark academic / journal publishers. */
export const JOURNAL_HOST_FRAGMENTS = [
  "doi.org",
  "jstor.org",
  "springer.com",
  "springerlink.com",
  "sciencedirect.com",
  "elsevier.com",
  "wiley.com",
  "onlinelibrary.wiley.com",
  "tandfonline.com",
  "sagepub.com",
  "oup.com",
  "academic.oup.com",
  "cambridge.org",
  "cambridgecore",
  "ieee.org",
  "acm.org",
  "nih.gov",
  "pubmed",
  "ssrn.com",
  "arxiv.org",
  "researchgate.net",
  "plos.org",
  "biomedcentral.com",
  "frontiersin.org",
  "mdpi.com",
  "karger.com",
  "degruyter.com",
  "emerald.com",
  "informs.org",
  "acs.org",
  "rsc.org",
] as const

/** Host fragments that mark book retailers / catalog pages. */
export const BOOK_HOST_FRAGMENTS = [
  "amazon.com",
  "amazon.co",
  "books.google.",
  "play.google.com/books",
  "goodreads.com",
  "barnesandnoble.com",
  "bookshop.org",
  "penguinrandomhouse.com",
  "harpercollins.com",
  "simonandschuster.com",
  "macmillan.com",
  "oup.com/academic/product",
  "cambridge.org/core/books",
  "worldcat.org",
  "openlibrary.org",
] as const

/** Classification result for one card. */
export interface CardSourceClassification {
  /** Medium bucket (`news` / `journals` / `books` / `other`). */
  sourceType: CardSourceType
  /** Outlet browse slug when one could be resolved (`nytimes`, `slate`, …). */
  sourceOutlet: string | null
  /** Human label for the outlet or type page. */
  label: string
  /** Hostname from `sourceUrl` when present (no `www.`). */
  host: string | null
}

/** What `/source/{slug}` resolved to. */
export type SourceBrowseTarget =
  | {
      kind: "type"
      slug: SourceTypeAggregateSlug
      sourceType: SourceTypeAggregateSlug
      label: string
      description: string
    }
  | {
      kind: "outlet"
      slug: string
      label: string
      sourceType: CardSourceType
      outlet: KnownOutlet | null
      description: string
    }

const TYPE_PAGE_COPY: Record<
  SourceTypeAggregateSlug,
  { label: string; description: string }
> = {
  books: {
    label: "Books",
    description: "Top evidence cards cut from books and book publishers.",
  },
  journals: {
    label: "Journals",
    description: "Top evidence cards cut from academic journals and DOI-linked papers.",
  },
  news: {
    label: "News",
    description: "Top evidence cards cut from news outlets and magazines.",
  },
}

/** True when `slug` is a source-type aggregation page. */
export function isSourceTypeAggregateSlug(slug: string): slug is SourceTypeAggregateSlug {
  return (SOURCE_TYPE_AGGREGATE_SLUGS as readonly string[]).includes(slug)
}

/** Looks up a known outlet by its browse slug. */
export function findKnownOutlet(slug: string): KnownOutlet | undefined {
  const normalized = normalizeSourceSlug(slug)
  return KNOWN_OUTLETS.find((outlet) => outlet.slug === normalized)
}

/**
 * Normalizes a user- or URL-facing source slug to a stable key.
 *
 * Strips path noise, lowercases, drops a leading `www.`, and collapses
 * punctuation so `New-York-Times`, `nytimes.com`, and `nytimes` agree.
 * Known-outlet domains win; everything else goes through the shared
 * {@link canonicalizeSourceSlug} alias table used by `/cite/…`.
 */
export function normalizeSourceSlug(value: string | null | undefined): string {
  const raw = String(value ?? "").trim()
  if (!raw) return ""

  // A pasted host or URL should reduce to the outlet key, not the TLD.
  let hostOrToken = raw
  try {
    if (/^https?:\/\//i.test(raw) || raw.includes("/")) {
      const url = new URL(raw.includes("://") ? raw : `https://${raw}`)
      hostOrToken = url.hostname
    }
  } catch {
    hostOrToken = raw.split("/")[0] ?? raw
  }

  const host = hostOrToken.replace(/^www\./i, "").toLowerCase()
  const known = KNOWN_OUTLETS.find(
    (outlet) =>
      outlet.slug === host ||
      outlet.domains.some((domain) => host === domain || host.endsWith(`.${domain}`)),
  )
  if (known) return known.slug

  if (host.includes(".")) {
    return sourceSlugFromHostname(host)
  }

  return canonicalizeSourceSlug(normalizeSourceSlugToken(host))
}

/** Hostname without `www.` from a source URL, or `null`. */
export function hostFromSourceUrl(sourceUrl: string | null | undefined): string | null {
  const trimmed = (sourceUrl ?? "").trim()
  if (!trimmed) return null
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    const host = url.hostname.replace(/^www\./i, "").toLowerCase()
    return host.includes(".") ? host : null
  } catch {
    return null
  }
}

function hostMatchesFragment(host: string, fragment: string): boolean {
  const needle = fragment.toLowerCase()
  if (needle.includes("/")) {
    // Path-aware fragments are matched against the original URL separately.
    return false
  }
  return host === needle || host.endsWith(`.${needle}`) || host.includes(needle)
}

function urlMatchesFragment(url: string, fragment: string): boolean {
  return url.toLowerCase().includes(fragment.toLowerCase())
}

function citeIncludesAlias(cite: string, alias: string): boolean {
  const haystack = cite.toLowerCase()
  const needle = alias.toLowerCase().trim()
  if (!needle) return false
  return haystack.includes(needle)
}

function looksLikeBookCite(cite: string): boolean {
  return (
    /\bisbn[-:]?\s*\d/i.test(cite) ||
    /\buniversity press\b/i.test(cite) ||
    /\b(press|publishers?)\b/i.test(cite) && /\bpp?\.\s*\d/i.test(cite) ||
    /\bed(s)?\.\s*[A-Z]/i.test(cite) && /\b(press|books?)\b/i.test(cite)
  )
}

function looksLikeJournalCite(cite: string): boolean {
  return (
    /\bdoi\s*[:.]?\s*10\.\d{4,}/i.test(cite) ||
    /\bvol\.?\s*\d+/i.test(cite) ||
    /\b(no|number|issue)\.?\s*\d+/i.test(cite) && /\bpp?\.\s*\d+/i.test(cite) ||
    /\(\d{4}\)\s*\d+\s*[-–]\s*\d+/.test(cite)
  )
}

/**
 * Classifies a card into a source type and optional outlet slug.
 *
 * Preference order: known outlet domain → journal/book host → known cite
 * alias → cite heuristics → residual `other` with a guessed outlet slug from
 * the hostname when present.
 */
export function classifyCardSource(card: {
  sourceUrl?: string | null
  cite?: string | null
  fullcite?: string | null
}): CardSourceClassification {
  const cite = `${card.cite ?? ""} ${card.fullcite ?? ""}`.trim()
  const sourceUrl = (card.sourceUrl ?? "").trim()
  const host = hostFromSourceUrl(sourceUrl)

  if (host) {
    for (const outlet of KNOWN_OUTLETS) {
      if (outlet.domains.some((domain) => hostMatchesFragment(host, domain))) {
        return {
          sourceType: outlet.type,
          sourceOutlet: outlet.slug,
          label: outlet.label,
          host,
        }
      }
    }
  }

  if (sourceUrl || host) {
    const url = sourceUrl || `https://${host}`
    if (
      JOURNAL_HOST_FRAGMENTS.some(
        (fragment) =>
          (host && hostMatchesFragment(host, fragment)) || urlMatchesFragment(url, fragment),
      )
    ) {
      const outletSlug = host ? normalizeSourceSlug(host) : null
      const known = outletSlug ? findKnownOutlet(outletSlug) : undefined
      return {
        sourceType: "journals",
        sourceOutlet: known?.slug ?? outletSlug,
        label: known?.label ?? (host ? host : "Journals"),
        host,
      }
    }
    if (
      BOOK_HOST_FRAGMENTS.some(
        (fragment) =>
          (host && hostMatchesFragment(host, fragment)) || urlMatchesFragment(url, fragment),
      )
    ) {
      return {
        sourceType: "books",
        sourceOutlet: host ? normalizeSourceSlug(host) : null,
        label: "Books",
        host,
      }
    }
  }

  for (const outlet of KNOWN_OUTLETS) {
    if (outlet.citeAliases.some((alias) => citeIncludesAlias(cite, alias))) {
      return {
        sourceType: outlet.type,
        sourceOutlet: outlet.slug,
        label: outlet.label,
        host,
      }
    }
  }

  if (looksLikeJournalCite(cite)) {
    return {
      sourceType: "journals",
      sourceOutlet: host ? normalizeSourceSlug(host) : null,
      label: host ?? "Journals",
      host,
    }
  }
  if (looksLikeBookCite(cite)) {
    return {
      sourceType: "books",
      sourceOutlet: host ? normalizeSourceSlug(host) : null,
      label: "Books",
      host,
    }
  }

  if (host) {
    const slug = normalizeSourceSlug(host)
    return {
      sourceType: "news",
      sourceOutlet: slug || null,
      label: host,
      host,
    }
  }

  return {
    sourceType: "other",
    sourceOutlet: null,
    label: "Other sources",
    host: null,
  }
}

/**
 * Resolves a `/source/{slug}` path into an outlet page or type aggregation.
 *
 * Unknown outlet slugs still resolve as outlet pages so `/source/vox` can
 * match cards whose URL hostname normalizes to `vox`.
 */
export function resolveSourceBrowseTarget(slug: string): SourceBrowseTarget | null {
  const normalized = normalizeSourceSlug(slug)
  if (!normalized) return null

  if (isSourceTypeAggregateSlug(normalized)) {
    const copy = TYPE_PAGE_COPY[normalized]
    return {
      kind: "type",
      slug: normalized,
      sourceType: normalized,
      label: copy.label,
      description: copy.description,
    }
  }

  const outlet = findKnownOutlet(normalized) ?? null
  const label = outlet?.label ?? titleCaseSlug(normalized)
  return {
    kind: "outlet",
    slug: normalized,
    label,
    sourceType: outlet?.type ?? "news",
    outlet,
    description: `Top evidence cards from ${label}.`,
  }
}

function titleCaseSlug(slug: string): string {
  if (slug.length <= 4 && slug === slug.toLowerCase()) return slug.toUpperCase()
  return slug.replace(/-/g, " ").replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
}

/** Path of a source browse page. */
export const SOURCE_BROWSE_PATH = "/source"

/** Builds `/source/{slug}` for an outlet or type aggregation. */
export function buildSourceBrowseHref(slug: string): string {
  const normalized = normalizeSourceSlug(slug)
  return normalized ? `${SOURCE_BROWSE_PATH}/${encodeURIComponent(normalized)}` : SOURCE_BROWSE_PATH
}

/**
 * Domains and cite aliases used to SQL-filter cards for an outlet slug.
 *
 * Unknown slugs fall back to matching the slug itself against `source_url`
 * and cite text.
 */
export function outletMatchTerms(slug: string): { domains: string[]; aliases: string[] } {
  const normalized = normalizeSourceSlug(slug)
  const outlet = findKnownOutlet(normalized)
  if (outlet) {
    return {
      domains: [...outlet.domains],
      aliases: [...outlet.citeAliases, outlet.label, outlet.slug],
    }
  }
  return {
    domains: normalized ? [normalized] : [],
    aliases: normalized ? [normalized] : [],
  }
}

/**
 * Host/path fragments used to SQL-filter cards for a source-type page.
 */
export function sourceTypeMatchFragments(type: CardSourceType): string[] {
  if (type === "journals") {
    return [
      ...JOURNAL_HOST_FRAGMENTS,
      ...KNOWN_OUTLETS.filter((outlet) => outlet.type === "journals").flatMap((outlet) => [
        ...outlet.domains,
        ...outlet.citeAliases,
      ]),
    ]
  }
  if (type === "books") {
    return [...BOOK_HOST_FRAGMENTS, "isbn", "university press"]
  }
  if (type === "news") {
    return KNOWN_OUTLETS.filter((outlet) => outlet.type === "news").flatMap((outlet) => [
      ...outlet.domains,
      ...outlet.citeAliases,
    ])
  }
  return []
}

/** Featured outlet/type chips shown on the `/source` index. */
export function featuredSourceBrowseLinks(): { href: string; label: string; kind: "type" | "outlet" }[] {
  return [
    { href: buildSourceBrowseHref("journals"), label: "Journals", kind: "type" },
    { href: buildSourceBrowseHref("books"), label: "Books", kind: "type" },
    { href: buildSourceBrowseHref("news"), label: "News", kind: "type" },
    ...KNOWN_OUTLETS.filter((outlet) => outlet.type === "news")
      .slice(0, 8)
      .map((outlet) => ({
        href: buildSourceBrowseHref(outlet.slug),
        label: outlet.label,
        kind: "outlet" as const,
      })),
  ]
}
