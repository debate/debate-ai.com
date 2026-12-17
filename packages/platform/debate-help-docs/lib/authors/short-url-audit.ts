/**
 * @file short-url-audit.ts
 * @description Classifies extracted Synergy / journal References citations by
 * URL presence, book vs other, and known short-link hosts (TinyURL, Bitly,
 * shorturl.ly, linx.ly, …). Pure over the authors dataset — no network — so
 * the admin panel can list every short URL and every missing URL before a
 * validate/find run hits the network.
 *
 * Short-link context the panel surfaces:
 * - TinyURL (since 2002): free and paid personal links do not expire; free
 *   bulk / API links expire after 90 days; free accounts cannot edit or delete
 *   a destination after creation.
 * - Common alternatives in the corpus: Bitly (`bit.ly`), shorturl.ly, linx.ly.
 */
import type { CitationRecord } from './types';
import type { SourceKind } from '../reference-display';

/** Known URL shorteners we treat as “short URLs” in the audit. */
export const SHORT_URL_HOSTS = [
  'tinyurl.com',
  'bit.ly',
  'bitly.com',
  'shorturl.ly',
  'linx.ly',
  't.co',
  'is.gd',
  'goo.gl',
  'ow.ly',
  'buff.ly',
  'cutt.ly',
  'rebrand.ly',
  'shorturl.at',
  'tiny.cc',
  'rb.gy',
] as const;

export type ShortUrlProvider =
  | 'tinyurl'
  | 'bitly'
  | 'shorturl.ly'
  | 'linx.ly'
  | 'other';

export type UrlPresence = 'has-url' | 'no-url';

export type UrlFindProvider = 'open-library' | 'crossref' | 'google-books' | 'worldcat';

/** A public search page an editor can open to hunt a missing URL. */
export interface UrlFindQuery {
  provider: UrlFindProvider;
  label: string;
  url: string;
}

/** One References citation as the admin URL audit lists it. */
export interface CitationUrlRow {
  id: string;
  collection: string;
  entryNumber: number;
  title: string;
  chicagoText: string;
  sourceKind: SourceKind;
  url: string;
  urlPresence: UrlPresence;
  isBook: boolean;
  isShortUrl: boolean;
  shortUrlProvider: ShortUrlProvider | null;
  /** Search links for citations with no URL (empty when a URL is already present). */
  findQueries: UrlFindQuery[];
}

export interface CitationUrlAuditStats {
  total: number;
  books: number;
  withUrl: number;
  withoutUrl: number;
  shortUrls: number;
  booksWithoutUrl: number;
  shortUrlByProvider: Record<ShortUrlProvider, number>;
}

export interface CitationUrlAudit {
  stats: CitationUrlAuditStats;
  /** Deduped short links (first citation id wins when the same short URL repeats). */
  shortUrls: CitationUrlRow[];
  books: CitationUrlRow[];
  withUrl: CitationUrlRow[];
  withoutUrl: CitationUrlRow[];
  rows: CitationUrlRow[];
}

const EMPTY_PROVIDER_COUNTS: Record<ShortUrlProvider, number> = {
  tinyurl: 0,
  bitly: 0,
  'shorturl.ly': 0,
  'linx.ly': 0,
  other: 0,
};

/** Hostname of a URL, lowercased, without a trailing dot; empty when unparsable. */
export function urlHostname(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

/** Whether the host is (or is a subdomain of) a known shortener. */
export function isShortUrlHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (!h) return false;
  return SHORT_URL_HOSTS.some((known) => h === known || h.endsWith(`.${known}`));
}

/** Whether a citation URL points at a known shortener. */
export function isShortUrl(url: string): boolean {
  return isShortUrlHost(urlHostname(url));
}

/** Which shortener family a URL belongs to, if any. */
export function shortUrlProvider(url: string): ShortUrlProvider | null {
  const host = urlHostname(url);
  if (!isShortUrlHost(host)) return null;
  if (host === 'tinyurl.com' || host.endsWith('.tinyurl.com') || host === 'tiny.cc') return 'tinyurl';
  if (host === 'bit.ly' || host === 'bitly.com' || host.endsWith('.bitly.com')) return 'bitly';
  if (host === 'shorturl.ly' || host.endsWith('.shorturl.ly')) return 'shorturl.ly';
  if (host === 'linx.ly' || host.endsWith('.linx.ly')) return 'linx.ly';
  return 'other';
}

function encodeQuery(parts: string[]): string {
  return encodeURIComponent(parts.map((part) => part.trim()).filter(Boolean).join(' '));
}

/**
 * Public search URLs for finding a missing source page. Books prefer Open
 * Library and Google Books; articles prefer Crossref. WorldCat is always
 * offered as a fallback catalogue search.
 */
export function buildUrlFindQueries(citation: Pick<CitationRecord, 'title' | 'chicagoText' | 'year' | 'sourceKind'>): UrlFindQuery[] {
  const title = citation.title.trim() || citation.chicagoText.slice(0, 120).trim();
  if (!title) return [];
  const year = citation.year && /^\d{4}/.test(citation.year) ? citation.year.slice(0, 4) : '';
  const q = encodeQuery([title, year]);
  const queries: UrlFindQuery[] = [];
  if (citation.sourceKind === 'book') {
    queries.push({
      provider: 'open-library',
      label: 'Open Library',
      url: `https://openlibrary.org/search?q=${q}`,
    });
    queries.push({
      provider: 'google-books',
      label: 'Google Books',
      url: `https://www.google.com/search?tbm=bks&q=${q}`,
    });
  } else {
    queries.push({
      provider: 'crossref',
      label: 'Crossref',
      url: `https://search.crossref.org/?q=${q}`,
    });
  }
  queries.push({
    provider: 'worldcat',
    label: 'WorldCat',
    url: `https://www.worldcat.org/search?q=${q}`,
  });
  return queries;
}

function toRow(citation: CitationRecord): CitationUrlRow {
  const url = citation.url?.trim() ?? '';
  const hasUrl = Boolean(url);
  const short = hasUrl && isShortUrl(url);
  return {
    id: citation.id,
    collection: citation.collection,
    entryNumber: citation.entryNumber,
    title: citation.title,
    chicagoText: citation.chicagoText,
    sourceKind: citation.sourceKind,
    url,
    urlPresence: hasUrl ? 'has-url' : 'no-url',
    isBook: citation.sourceKind === 'book',
    isShortUrl: short,
    shortUrlProvider: short ? shortUrlProvider(url) : null,
    findQueries: hasUrl ? [] : buildUrlFindQueries(citation),
  };
}

/**
 * Builds the admin URL audit from extracted citations.
 *
 * Short URLs are deduped by normalised href so the same TinyURL shared across
 * journal folders appears once (the earliest citation id wins). Books / has-URL
 * / no-URL lists keep every citation.
 */
export function buildCitationUrlAudit(citations: readonly CitationRecord[]): CitationUrlAudit {
  const rows = citations.map(toRow);
  const shortUrlByProvider = { ...EMPTY_PROVIDER_COUNTS };
  const seenShort = new Set<string>();
  const shortUrls: CitationUrlRow[] = [];
  for (const row of rows) {
    if (!row.isShortUrl) continue;
    const key = row.url.replace(/\/$/, '').toLowerCase();
    if (seenShort.has(key)) continue;
    seenShort.add(key);
    shortUrls.push(row);
    const provider = row.shortUrlProvider ?? 'other';
    shortUrlByProvider[provider] += 1;
  }
  const books = rows.filter((row) => row.isBook);
  const withUrl = rows.filter((row) => row.urlPresence === 'has-url');
  const withoutUrl = rows.filter((row) => row.urlPresence === 'no-url');
  return {
    stats: {
      total: rows.length,
      books: books.length,
      withUrl: withUrl.length,
      withoutUrl: withoutUrl.length,
      shortUrls: shortUrls.length,
      booksWithoutUrl: books.filter((row) => row.urlPresence === 'no-url').length,
      shortUrlByProvider,
    },
    shortUrls,
    books,
    withUrl,
    withoutUrl,
    rows,
  };
}
