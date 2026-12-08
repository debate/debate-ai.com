/**
 * @file paper-counts.ts
 * @description The word and reference counts shown as badges on each Volume 1
 * paper card of the About Journal page (`content/docs/journal/index.mdx`), worked
 * out from the paper's source MDX so the badges can be checked against it.
 *
 * Words: every page of the paper's folder except its References page, counted
 * with `pageStats` (the same count as the page Info button), which leaves out
 * frontmatter, code blocks, imports, tags and components, link URLs and
 * Markdown punctuation. References: the top-level numbered items in the
 * paper's `references.mdx`, or 0 when the paper has no references list.
 *
 * Presumed pages: the journal has no print pagination, so each paper is given
 * `ceil(words / WORDS_PER_PAGE)` pages (at least 1), and the papers of Volume 1
 * are numbered consecutively from page 1 in the order of the cards
 * ({@link VOLUME_1_PAPERS}). The citation line on each card is built from the
 * paper's own title, byline and DOI (`paperCitation`).
 * Node-only: it reads the content folder.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageStats } from '../fumadocs/page-stats';

export const JOURNAL_CONTENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'docs', 'journal');

const REFERENCES_FILE = 'references.mdx';
const REFERENCE_ITEM = /^\d+\. /gm;

export interface PaperCounts {
  words: number;
  references: number;
}

/** The count badges for the paper in `content/docs/journal/<slug>/`. */
export function paperCounts(slug: string, contentDir: string = JOURNAL_CONTENT_DIR): PaperCounts {
  const dir = join(contentDir, slug);
  const words = readdirSync(dir)
    .filter((name) => name.endsWith('.mdx') && name !== REFERENCES_FILE)
    .reduce((sum, name) => sum + pageStats(readFileSync(join(dir, name), 'utf8')).words, 0);
  const referencesFile = join(dir, REFERENCES_FILE);
  const references = existsSync(referencesFile)
    ? (readFileSync(referencesFile, 'utf8').match(REFERENCE_ITEM)?.length ?? 0)
    : 0;
  return { words, references };
}

/** `7,240 words` */
export function wordsLabel(words: number): string {
  return `${words.toLocaleString('en-US')} ${words === 1 ? 'word' : 'words'}`;
}

/** `38 references` */
export function referencesLabel(references: number): string {
  return `${references} ${references === 1 ? 'reference' : 'references'}`;
}

/** The Volume 1 (2027) papers in the order of the cards on the About Journal page, which is also their page order. */
export const VOLUME_1_PAPERS = [
  'synergy-slayer-collective-consciousness',
  'synergy-slayer-critiques',
  'synergy-slayer-critical-theory',
  'synergy-slayer-intrinsicness',
  'synergy-slayer-activism',
] as const;

/** Words per page used to presume a paper's length in pages. */
export const WORDS_PER_PAGE = 450;

/** The journal, volume, issue and year every Volume 1 (2027) citation carries. */
export const JOURNAL_CITATION = { journal: 'Debate Argument Intelligence Journal', volume: 1, issue: 1, year: 2027 } as const;

/** The byline used when a paper's own byline names no person. */
export const JOURNAL_BYLINE = 'Debate AI Institute';

export interface PageRange {
  first: number;
  last: number;
}

/** Whole pages a paper of `words` words is presumed to fill. */
export function presumedPages(words: number): number {
  return Math.max(1, Math.ceil(words / WORDS_PER_PAGE));
}

/** Consecutive presumed page ranges for `slugs`, starting at page 1. */
export function presumedPageRanges(
  slugs: readonly string[] = VOLUME_1_PAPERS,
  contentDir: string = JOURNAL_CONTENT_DIR,
): Record<string, PageRange> {
  const ranges: Record<string, PageRange> = {};
  let next = 1;
  for (const slug of slugs) {
    const pages = presumedPages(paperCounts(slug, contentDir).words);
    ranges[slug] = { first: next, last: next + pages - 1 };
    next += pages;
  }
  return ranges;
}

/** `pp. 1–37` */
export function pagesLabel({ first, last }: PageRange): string {
  return `pp. ${first}–${last}`;
}

/** `Volume 1, Issue 1`; the volume's year (2027) is shown on the volume heading and in each citation. */
export function volumeLabel(): string {
  return `Volume ${JOURNAL_CITATION.volume}, Issue ${JOURNAL_CITATION.issue}`;
}

export interface PaperMeta {
  title: string;
  /** Chicago form for a byline that names a person (`Last, First`), or `Debate AI Institute` when the byline names no person. */
  author: string;
  /** The `https://doi.org/…` link of the paper's `**DOI: [..](..)**` line, when it has one. */
  doi?: string;
  /** The year of the `Published: 2027 (Original: May 2026)` line of the paper's header. */
  publishedYear?: number;
  /** The month and year the paper first appeared, from the `Original: May 2026` part of that line. */
  original?: string;
}

/** Title, author and DOI of the paper in `content/docs/journal/<slug>/index.mdx`, read from its frontmatter and byline. */
export function paperMeta(slug: string, contentDir: string = JOURNAL_CONTENT_DIR): PaperMeta {
  const source = readFileSync(join(contentDir, slug, 'index.mdx'), 'utf8');
  const title = source.match(/^title: "?(.+?)"?$/m)?.[1] ?? slug;
  const person = source.match(/^\*\*(.+?), Debate AI Institute\b/m)?.[1];
  const words = person?.split(' ') ?? [];
  const author = person ? `${words.at(-1)}, ${words.slice(0, -1).join(' ')}` : JOURNAL_BYLINE;
  const doi = source.match(/^\*\*DOI: \[[^\]]+\]\((https:\/\/doi\.org\/[^)]+)\)\*\*$/m)?.[1];
  const published = source.match(/Published: (\d{4})(?: \(Original: ([A-Za-z]+ \d{4})\))?/);
  return { title, author, doi, publishedYear: published ? Number(published[1]) : undefined, original: published?.[2] };
}

/** `Published 2027 · Original: May 2026` */
export function publishedLabel({ original }: Pick<PaperMeta, 'original'>): string {
  const published = `Published ${JOURNAL_CITATION.year}`;
  return original ? `${published} \u00B7 Original: ${original}` : published;
}

/** The text of a paper's Chicago citation, with the journal title unmarked (`copyText`) or in `<em>` (`html`). */
export function paperCitation(meta: PaperMeta, range: PageRange): { copyText: string; html: string } {
  const { journal, volume, issue, year } = JOURNAL_CITATION;
  const doi = meta.doi ? ` ${meta.doi}.` : '';
  const build = (journalTitle: string) =>
    `${meta.author}. \u201C${meta.title}.\u201D ${journalTitle} ${volume}, no. ${issue} (${year}): ${range.first}\u2013${range.last}.${doi}`;
  return { copyText: build(journal), html: build(`<em>${journal}</em>`) };
}
