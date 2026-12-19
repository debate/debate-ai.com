import { describe, expect, it } from 'vite-plus/test';
import {
  buildCitationUrlAudit,
  buildUrlFindQueries,
  isShortUrl,
  shortUrlProvider,
  urlHostname,
} from '../../lib/authors/short-url-audit';
import type { CitationRecord } from '../../lib/authors/types';

function citation(partial: Partial<CitationRecord> & Pick<CitationRecord, 'id' | 'title' | 'sourceKind'>): CitationRecord {
  return {
    collection: 'journal/critiques',
    collectionTitle: 'Critiques',
    pagePath: '/journal/critiques/references',
    anchor: partial.id.split('#')[1] ?? 'ref',
    entryNumber: 1,
    chicago: partial.title,
    chicagoText: partial.title,
    year: '2020',
    yearNumber: 2020,
    container: '',
    url: '',
    summary: '',
    qualification: '',
    quoteHtml: '',
    quoteText: '',
    quoteWordCount: 0,
    quoteStatus: 'missing',
    etAl: false,
    citedIn: [],
    authors: [],
    ...partial,
  };
}

describe('short URL detection', () => {
  it('recognises TinyURL, Bitly, shorturl.ly and linx.ly hosts', () => {
    expect(isShortUrl('https://tinyurl.com/mry5smf5')).toBe(true);
    expect(isShortUrl('https://bit.ly/4d5Kyh9')).toBe(true);
    expect(isShortUrl('https://shorturl.ly/d5pln')).toBe(true);
    expect(isShortUrl('https://linx.ly/abc')).toBe(true);
    expect(isShortUrl('https://doi.org/10.1/xyz')).toBe(false);
    expect(isShortUrl('https://nypost.com/story')).toBe(false);
  });

  it('maps hosts to providers and accepts bare hosts', () => {
    expect(shortUrlProvider('https://tinyurl.com/x')).toBe('tinyurl');
    expect(shortUrlProvider('bit.ly/x')).toBe('bitly');
    expect(shortUrlProvider('https://shorturl.ly/x')).toBe('shorturl.ly');
    expect(shortUrlProvider('https://example.com')).toBeNull();
    expect(urlHostname('TINYURL.COM/x')).toBe('tinyurl.com');
  });
});

describe('buildUrlFindQueries', () => {
  it('offers Open Library and Google Books for books', () => {
    const queries = buildUrlFindQueries({
      title: 'Uprooting War',
      chicagoText: 'Martin, Brian. Uprooting War.',
      year: '1990',
      sourceKind: 'book',
    });
    expect(queries.map((q) => q.provider)).toEqual(['open-library', 'google-books', 'worldcat']);
    expect(queries[0]!.url).toContain('openlibrary.org/search');
    expect(queries[0]!.url).toContain(encodeURIComponent('Uprooting War 1990'));
  });

  it('offers Crossref for non-books', () => {
    const queries = buildUrlFindQueries({
      title: 'An Article',
      chicagoText: 'Smith. “An Article.”',
      year: '2001',
      sourceKind: 'journal',
    });
    expect(queries.map((q) => q.provider)).toEqual(['crossref', 'worldcat']);
  });
});

describe('buildCitationUrlAudit', () => {
  const rows = [
    citation({
      id: 'journal/critiques#ref-a',
      title: 'Book One',
      sourceKind: 'book',
      url: 'https://tinyurl.com/abc',
      entryNumber: 1,
    }),
    citation({
      id: 'journal/activism#ref-a-dup',
      title: 'Book One again',
      sourceKind: 'book',
      url: 'https://tinyurl.com/abc/',
      collection: 'journal/activism',
      entryNumber: 2,
    }),
    citation({
      id: 'journal/critiques#ref-b',
      title: 'News',
      sourceKind: 'news',
      url: 'https://shorturl.ly/xyz',
      entryNumber: 3,
    }),
    citation({
      id: 'journal/critiques#ref-c',
      title: 'Plain book',
      sourceKind: 'book',
      url: '',
      entryNumber: 4,
    }),
    citation({
      id: 'journal/critiques#ref-d',
      title: 'DOI article',
      sourceKind: 'journal',
      url: 'https://doi.org/10.1/xyz',
      entryNumber: 5,
    }),
  ];

  const audit = buildCitationUrlAudit(rows);

  it('classifies books, has-URL, no-URL and short URLs', () => {
    expect(audit.stats).toMatchObject({
      total: 5,
      books: 3,
      withUrl: 4,
      withoutUrl: 1,
      shortUrls: 2,
      booksWithoutUrl: 1,
    });
    expect(audit.stats.shortUrlByProvider.tinyurl).toBe(1);
    expect(audit.stats.shortUrlByProvider['shorturl.ly']).toBe(1);
  });

  it('dedupes the same short URL across collections', () => {
    expect(audit.shortUrls.map((row) => row.id)).toEqual([
      'journal/critiques#ref-a',
      'journal/critiques#ref-b',
    ]);
  });

  it('attaches find queries only when a URL is missing', () => {
    expect(audit.withoutUrl).toHaveLength(1);
    expect(audit.withoutUrl[0]!.findQueries.length).toBeGreaterThan(0);
    expect(audit.withUrl.every((row) => row.findQueries.length === 0)).toBe(true);
  });
});
