/**
 * @file rehype-citation-cards.ts
 * @description Fumadocs MDX extension that links author-date citations to a
 * References page and shows the cited card on hover.
 *
 * For every page in a configured folder, each in-text citation that matches an
 * entry of that folder's References page (`citation-cards.ts` does the
 * matching) becomes a `<CitationCard>` — a link to the entry's anchor that
 * opens a tooltip with the entry's number, bibliography line, author
 * qualifications and full card text (`components/guides/citation-card.tsx`).
 * Citations with no entry stay plain text. On the References page itself,
 * each list item gets the `id` those links point at, and a `<ReferenceQuoteStatus>`
 * icon on its summary line saying whether the entry's card text is there
 * (`lib/reference-quote-status.ts`, `components/guides/reference-quote-status.tsx`).
 *
 * Each citation carries a stable anchor id (`citation-links.ts`), and each
 * cited entry starts with a `<ReferenceBacklinks>` icon button linking to the
 * first place that cites it (and to the others), found by scanning the folder's pages
 * (`citation-backlinks.ts`, `components/guides/reference-backlinks.tsx`).
 *
 * Runs as a rehype plugin, after Fumadocs has taken each page's processed
 * Markdown, so the "Copy Markdown" / llms.txt exports keep the citations as
 * plain text. Text inside links, code and headings is left alone.
 *
 * Reusable: register it with one `CitationCollection` per folder that has its
 * own References page. The Synergy Slayer papers and the Debate AI Collective
 * Consciousness paper are registered by default.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { contentFolderUrl } from '../fumadocs/base-path';
import {
  buildCitationIndex,
  citeAuthors,
  htmlToText,
  parseReferences,
  spokenCite,
  type CitationIndex,
  type ReferenceEntry,
} from './citation-cards';
import { buildBacklinks, type BacklinkMap, type PageBacklinks } from './citation-backlinks';
import { linkCitations, type HastNode } from './citation-links';
import { referenceQuoteStatus } from '../reference-quote-status';
import {
  COLLECTIVE_CONSCIOUSNESS_DIR,
  SYNERGY_SLAYER_ACTIVISM_DIR,
  SYNERGY_SLAYER_COLLECTIVE_CONSCIOUSNESS_DIR,
  SYNERGY_SLAYER_CRITICAL_THEORY_DIR,
  SYNERGY_SLAYER_DIR,
  SYNERGY_SLAYER_DIVERSITY_DIR,
  SYNERGY_SLAYER_INTRINSICNESS_DIR,
} from './remark-debate-highlight';

/** A docs folder whose pages cite the entries of one References page. */
export interface CitationCollection {
  /** Content-relative folder, with a trailing slash. */
  dir: string;
  /** The References page's file name inside `dir`. */
  references: string;
}

export { CITATION_COMPONENT } from './citation-links';

export const SYNERGY_SLAYER_CITATIONS: CitationCollection = {
  dir: SYNERGY_SLAYER_DIR,
  references: 'references.mdx',
};

export const SYNERGY_SLAYER_CRITICAL_THEORY_CITATIONS: CitationCollection = {
  dir: SYNERGY_SLAYER_CRITICAL_THEORY_DIR,
  references: 'references.mdx',
};

export const SYNERGY_SLAYER_INTRINSICNESS_CITATIONS: CitationCollection = {
  dir: SYNERGY_SLAYER_INTRINSICNESS_DIR,
  references: 'references.mdx',
};

export const SYNERGY_SLAYER_DIVERSITY_CITATIONS: CitationCollection = {
  dir: SYNERGY_SLAYER_DIVERSITY_DIR,
  references: 'references.mdx',
};

export const COLLECTIVE_CONSCIOUSNESS_CITATIONS: CitationCollection = {
  dir: COLLECTIVE_CONSCIOUSNESS_DIR,
  references: 'references.mdx',
};

export const SYNERGY_SLAYER_ACTIVISM_CITATIONS: CitationCollection = {
  dir: SYNERGY_SLAYER_ACTIVISM_DIR,
  references: 'references.mdx',
};

export const SYNERGY_SLAYER_COLLECTIVE_CONSCIOUSNESS_CITATIONS: CitationCollection = {
  dir: SYNERGY_SLAYER_COLLECTIVE_CONSCIOUSNESS_DIR,
  references: 'references.mdx',
};

interface LoadedReferences {
  mtimeMs: number;
  entries: ReferenceEntry[];
  index: CitationIndex;
}

/** Parsed References pages, re-read when the file changes (dev server). */
const cache = new Map<string, LoadedReferences>();

function loadReferencesFromSource(key: string, source: string): LoadedReferences {
  const cached = cache.get(key);
  // In-memory / SQL sources have no mtime; reuse the parse for the same string.
  const mtimeMs = source.length;
  if (cached?.mtimeMs === mtimeMs) return cached;
  const entries = parseReferences(source);
  const loaded = { mtimeMs, entries, index: buildCitationIndex(entries) };
  cache.set(key, loaded);
  return loaded;
}

function loadReferences(file: string, pages?: Record<string, string>): LoadedReferences | undefined {
  if (pages) {
    const normalized = file.replace(/\\/g, '/');
    const direct = pages[normalized] ?? pages[normalized.replace(/^\//, '')];
    if (direct) return loadReferencesFromSource(normalized, direct);
    // Content-relative key: …/journal/critiques/references.mdx → journal/critiques/references.mdx
    const at = normalized.indexOf('/journal/');
    if (at >= 0) {
      const rel = normalized.slice(at + 1);
      if (pages[rel]) return loadReferencesFromSource(rel, pages[rel]!);
    }
    if (normalized.startsWith('journal/') && pages[normalized]) {
      return loadReferencesFromSource(normalized, pages[normalized]!);
    }
    return undefined;
  }
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
  const cached = cache.get(file);
  if (cached?.mtimeMs === mtimeMs) return cached;
  const entries = parseReferences(readFileSync(file, 'utf8'));
  const loaded = { mtimeMs, entries, index: buildCitationIndex(entries) };
  cache.set(file, loaded);
  return loaded;
}

/** The URL of a References page, from the content-relative folder. */
export function referencesUrl(collection: CitationCollection): string {
  const page = collection.references.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '');
  return `${contentFolderUrl(collection.dir)}${page ? `/${page}` : ''}`.replace(/\/+$/, '');
}

/** The first ordered list of a page: the References list. */
function findOrderedList(node: HastNode): HastNode | undefined {
  if (node.type === 'element' && node.tagName === 'ol') return node;
  for (const child of node.children ?? []) {
    const found = findOrderedList(child);
    if (found) return found;
  }
  return undefined;
}

/** The MDX component each References entry's summary line ends with. */
export const QUOTE_STATUS_COMPONENT = 'ReferenceQuoteStatus';

/** The first `<summary>` under a node: an entry's citation line. */
function findSummary(node: HastNode): HastNode | undefined {
  if (node.tagName === 'summary' || node.name === 'summary') return node;
  for (const child of node.children ?? []) {
    const found = findSummary(child);
    if (found) return found;
  }
  return undefined;
}

/** The `<ReferenceQuoteStatus>` element for one entry. */
function quoteStatusElement(entry: ReferenceEntry, href: string): HastNode {
  const attribute = (name: string, value: string) => ({ type: 'mdxJsxAttribute', name, value });
  return {
    type: 'mdxJsxTextElement',
    name: QUOTE_STATUS_COMPONENT,
    attributes: [
      attribute('href', `${href}#${entry.id}`),
      attribute('status', referenceQuoteStatus(entry.cardHtml)),
      attribute('title', htmlToText(entry.citationHtml).replace(/\s+/g, ' ').trim()),
    ],
    children: [],
  };
}

/** The MDX component linking to the places an entry is cited. */
export const BACKLINKS_COMPONENT = 'ReferenceBacklinks';

/** The `<ReferenceBacklinks>` element for one cited entry. */
function backlinksElement(pages: PageBacklinks[]): HastNode {
  return {
    type: 'mdxJsxTextElement',
    name: BACKLINKS_COMPONENT,
    attributes: [{ type: 'mdxJsxAttribute', name: 'pages', value: JSON.stringify(pages) }],
    children: [],
  };
}

/**
 * What the References panel needs to list the page's own entries without
 * re-parsing their text: the first author's surname (the sort key), the authors
 * as the panel shows them, the year as cited, and the spoken cite.
 */
export function referenceData(entry: ReferenceEntry): Record<string, string> {
  return {
    dataReferenceNumber: String(entry.number),
    dataReferenceSurname: entry.surnames[0]?.trim() ?? '',
    dataReferenceAuthors: citeAuthors(entry),
    dataReferenceYear: entry.year,
    dataReferenceSpoken: spokenCite(entry),
  };
}

/**
 * Puts each entry's anchor id on its list item of the References page, and
 * its card-text status icon on the end of the summary line. An entry written
 * as plain Markdown, with no `<details>` card, has no summary and gets the
 * icon at the end of the item. A cited entry also gets its back-link icon
 * button at the very start of the summary (or item), before the author's
 * citation text; an uncited one gets none.
 */
function addAnchors(tree: HastNode, entries: ReferenceEntry[], href: string, backlinks: BacklinkMap): void {
  const list = findOrderedList(tree);
  const items = (list?.children ?? []).filter((child) => child.type === 'element' && child.tagName === 'li');
  items.forEach((item, i) => {
    const entry = entries[i];
    if (!entry) return;
    item.properties = {
      ...item.properties,
      id: entry.id,
      ...referenceData(entry),
    };
    const host = findSummary(item) ?? item;
    const pages = backlinks.get(entry.id);
    host.children = [
      ...(pages?.length ? [backlinksElement(pages)] : []),
      ...(host.children ?? []),
      quoteStatusElement(entry, href),
    ];
  });
}

/**
 * Collections are keyed as `journal/{paper}/` — the content-relative path
 * production compile uses. Full sources live in `journal-mdx/{paper}/` so they
 * stay out of the Worker bundle (`content/docs/journal/` is frontmatter stubs).
 * Matching has to see those disk paths as the same collection, or a compile of
 * the source files attaches no citation cards and no reference-panel data.
 */
function logicalJournalPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/(^|\/)journal-mdx\//g, '$1journal/');
}

/** The collection a file belongs to, and the path of its References page. */
function resolveCollection(
  filePath: string,
  collections: CitationCollection[],
): { collection: CitationCollection; referencesFile: string } | undefined {
  const normalized = filePath.replace(/\\/g, '/');
  const logical = logicalJournalPath(normalized);
  for (const collection of collections) {
    const dir = collection.dir.replace(/\/?$/, '/');
    if (!(logical === dir.slice(0, -1) || logical.startsWith(dir) || logical.includes(`/${dir}`))) {
      continue;
    }
    // Read the on-disk tree when the file itself lives under journal-mdx/.
    // Splice that folder out of the original path so an earlier `journal/`
    // segment in the absolute path is left alone.
    const paper = dir.replace(/^journal\//, '').replace(/\/$/, '');
    const marker = `journal-mdx/${paper}/`;
    const diskAt = normalized.indexOf(marker);
    if (diskAt >= 0) {
      const root = normalized.slice(0, diskAt + marker.length - 1);
      return { collection, referencesFile: path.posix.join(root, collection.references) };
    }
    const at = logical.indexOf(`/${dir}`);
    const root =
      at >= 0 ? logical.slice(0, at + 1 + dir.length) : logical.startsWith(dir) ? dir : `${dir}`;
    return {
      collection,
      referencesFile: path.posix.join(root.replace(/\/?$/, ''), collection.references),
    };
  }
  return undefined;
}

/**
 * Rehype plugin: author-date citations → `<CitationCard>` hover cards on the
 * pages of each collection, and anchor ids on each collection's References page.
 *
 * @param options.pages - Optional content-relative path → MDX source map for
 *   SQL / `@fumadocs/mdx-remote` compiles (no `node:fs`).
 */
export function rehypeCitationCards(
  options: { collections?: CitationCollection[]; pages?: Record<string, string> } = {},
) {
  const collections = options.collections ?? [
    SYNERGY_SLAYER_CITATIONS,
    SYNERGY_SLAYER_CRITICAL_THEORY_CITATIONS,
    SYNERGY_SLAYER_INTRINSICNESS_CITATIONS,
    SYNERGY_SLAYER_DIVERSITY_CITATIONS,
    COLLECTIVE_CONSCIOUSNESS_CITATIONS,
    SYNERGY_SLAYER_ACTIVISM_CITATIONS,
    SYNERGY_SLAYER_COLLECTIVE_CONSCIOUSNESS_CITATIONS,
  ];
  const pages = options.pages;
  return (tree: HastNode, file?: { path?: string; history?: string[] }) => {
    const filePath = file?.path ?? file?.history?.[0];
    if (!filePath) return;
    const resolved = resolveCollection(filePath, collections);
    if (!resolved) return;
    const loaded = loadReferences(resolved.referencesFile, pages);
    if (!loaded) return;
    const sameReferences =
      filePath.replace(/\\/g, '/') === resolved.referencesFile.replace(/\\/g, '/') ||
      path.resolve(filePath) === path.resolve(resolved.referencesFile);
    if (sameReferences) {
      const url = referencesUrl(resolved.collection);
      const backlinks = buildBacklinks(
        path.dirname(resolved.referencesFile),
        path.basename(resolved.referencesFile),
        contentFolderUrl(resolved.collection.dir),
        loaded.index,
        url,
        pages,
      );
      addAnchors(tree, loaded.entries, url, backlinks);
      return;
    }
    linkCitations(tree, loaded.index, referencesUrl(resolved.collection));
  };
}
