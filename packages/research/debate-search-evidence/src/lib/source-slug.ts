/**
 * @fileoverview Shared outlet / source slug helpers for `/cite/…` and `/source/…`.
 *
 * Cite permalinks append an optional source tail (`Brooks23nytimes`). Source
 * browse pages use the same token alone (`/source/nytimes`). Keep the
 * normalization rules here so the two routes never diverge on what "nytimes"
 * means.
 *
 * @module lib/source-slug
 */

/** Common outlet spellings → the short slug used in URLs. */
const SOURCE_ALIASES: Record<string, string> = {
  nyt: "nytimes",
  nytimes: "nytimes",
  newyorktimes: "nytimes",
  thenewyorktimes: "nytimes",
  washingtonpost: "washingtonpost",
  wapo: "washingtonpost",
  washpost: "washingtonpost",
  thewashingtonpost: "washingtonpost",
  wsj: "wsj",
  wallstreetjournal: "wsj",
  thewallstreetjournal: "wsj",
  foreignaffairs: "foreignaffairs",
  foreignpolicy: "foreignpolicy",
  theatlantic: "atlantic",
  atlantic: "atlantic",
  slate: "slate",
  politico: "politico",
  reuters: "reuters",
  apnews: "apnews",
  associatedpress: "apnews",
  economist: "economist",
  theeconomist: "economist",
  guardian: "guardian",
  theguardian: "guardian",
  bbc: "bbc",
  cnn: "cnn",
  foxnews: "foxnews",
  npr: "npr",
  time: "time",
  newsweek: "newsweek",
  books: "books",
  journals: "journals",
  journal: "journals",
}

/** Labels that mark a card as a book rather than a news outlet. */
const BOOK_HINTS = /\b(press|university press|oxford|cambridge|routledge|palgrave|penguin|harper|knopf|random house|mit press|yale|harvard|stanford|chicago|columbia)\b/i

/** Labels that mark a peer-reviewed journal rather than a news outlet. */
const JOURNAL_HINTS =
  /\b(journal|review|quarterly|proceedings|annals|transactions|letters)\b/i

/**
 * Collapses a free-text outlet name or hostname fragment into letters only.
 *
 * @param raw - Hostname label, cite source field, or typed slug.
 * @returns Lowercase letters only, or `""`.
 */
export function normalizeSourceSlugToken(raw: string | null | undefined): string {
  return String(raw ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]+/g, "")
}

/**
 * Maps a normalized token through {@link SOURCE_ALIASES}, else returns it.
 *
 * @param token - Already-normalized letters-only token.
 */
export function canonicalizeSourceSlug(token: string): string {
  if (!token) return ""
  return SOURCE_ALIASES[token] ?? token
}

/**
 * Builds the source slug from a hostname (`www.nytimes.com` → `nytimes`).
 *
 * Drops a leading `www.`, then takes the registrable label without the public
 * suffix (everything before the final `.com` / `.org` / …). Multi-part hosts
 * like `books.google.com` keep the left-most meaningful label (`books`).
 *
 * @param hostname - A URL hostname.
 * @returns The canonical source slug, or `""`.
 */
export function sourceSlugFromHostname(hostname: string | null | undefined): string {
  const host = String(hostname ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
  if (!host) return ""
  const bare = host.replace(/^www\./, "")
  const labels = bare.split(".").filter(Boolean)
  if (labels.length === 0) return ""
  // `nytimes.com` → nytimes; `books.google.com` → books; `doi.org` → doi
  const label = labels.length >= 2 ? labels[0]! : labels[0]!
  return canonicalizeSourceSlug(normalizeSourceSlugToken(label))
}

/**
 * Builds the source slug from a URL, when one is present.
 *
 * @param url - Absolute http(s) URL or nullish.
 */
export function sourceSlugFromUrl(url: string | null | undefined): string {
  if (!url) return ""
  try {
    return sourceSlugFromHostname(new URL(url).hostname)
  } catch {
    return ""
  }
}

/**
 * Builds the source slug from a free-text cite source / outlet label.
 *
 * Prefers known aliases (`New York Times` → `nytimes`), then falls back to the
 * letters-only form. Labels that look like books/journals map to the shared
 * type buckets the `/source/books` and `/source/journals` pages will use.
 *
 * @param label - Cite `source` text or outlet name.
 */
export function sourceSlugFromLabel(label: string | null | undefined): string {
  const text = String(label ?? "").trim()
  if (!text) return ""
  if (BOOK_HINTS.test(text)) return "books"
  if (JOURNAL_HINTS.test(text)) return "journals"
  const token = normalizeSourceSlugToken(text)
  return canonicalizeSourceSlug(token)
}

/**
 * Picks the best available source slug for a card.
 *
 * A stored/parsed URL wins (it is the stable outlet identity); otherwise the
 * cite's source label is used.
 *
 * @param input - URL and/or free-text source from the cite.
 */
export function resolveSourceSlug(input: {
  url?: string | null
  source?: string | null
}): string {
  return sourceSlugFromUrl(input.url) || sourceSlugFromLabel(input.source) || ""
}

/**
 * Flexible match between a slug's source tail and a card's outlet.
 *
 * Empty slug source matches any card. Otherwise either side may contain the
 * other after alias canonicalization (so `nytimes` matches `New York Times`).
 *
 * @param slugSource - Source tail from `/cite/…` or `/source/…`.
 * @param cardSource - Card outlet token (already slugified) or free text.
 */
export function sourceTokensMatch(
  slugSource: string | null | undefined,
  cardSource: string | null | undefined,
): boolean {
  const wanted = canonicalizeSourceSlug(normalizeSourceSlugToken(slugSource))
  if (!wanted) return true
  const got = canonicalizeSourceSlug(normalizeSourceSlugToken(cardSource))
  if (!got) return false
  return got === wanted || got.includes(wanted) || wanted.includes(got)
}
