/**
 * @file page-stats.ts
 * @description Counts for a docs page's Info button (`components/guides/page-info.tsx`):
 * words, reading time, sections, links, figures and so on, worked out on the
 * server from the page's processed Markdown and its table of contents.
 */
import { countSentences } from '../sentences';
import { readability, type Readability } from './readability';

/** Words a minute for the reading-time estimate (adult silent reading). */
export const WORDS_PER_MINUTE = 238;

export interface PageStats {
  words: number;
  characters: number;
  readingMinutes: number;
  paragraphs: number;
  /** Sentences of running prose, found with the `extract-webpage` sentence splitter (`lib/sentences.ts`). */
  sentences: number;
  /** Top-level sections (`##` headings). */
  sections: number;
  /** Every heading in the table of contents. */
  headings: number;
  links: number;
  images: number;
  tables: number;
  codeBlocks: number;
  /** Author-date citations, `(Smith 2004)` or `Smith (2004)`, and `[^n]` footnote marks. */
  citations: number;
  /**
   * Words inside highlighted text (`==highlighted==` passages and `<mark>` elements, the
   * Synergy Slayer papers' highlighting), each word counted once however many marks cover it.
   * Words are split by the same rule as `words`, so this never exceeds it.
   */
  highlightedWords: number;
  /** Readability score for the page's prose (`lib/fumadocs/readability.ts`). */
  readability: Readability;
}

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const HAS_WORD = /[\p{L}\p{N}]/u;
/**
 * Author-date citations: each part of `(Smith 2004, 12; Jones and Lee 1999a)`,
 * or a narrative `Smith (2004)` / `Smith et al. (2004)`.
 */
const AUTHOR_DATE =
  /(?:\((?:cf\. |see )?|; )\p{Lu}[\p{L}'’.-]+(?: (?:et al\.|and|&) \p{Lu}[\p{L}'’.-]*)?,? \d{4}[a-z]?(?=[;,:)])|\p{Lu}[\p{L}'’.-]+(?: et al\.)?(?:'s|’s)? \(\d{4}[a-z]?[,)]/gu;
const FENCE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm;

const HL_OPEN = '\uE000';
const HL_CLOSE = '\uE001';
const HL_CHARS = /[\uE000\uE001]/g;
const MD_HIGHLIGHT = /==(?=\S)[\s\S]*?\S==/g;
const MARK_TAG = /<mark\b[^>]*>|<\/mark>/gi;
const STATS_PARAGRAPH = /<p\b[^>]*className="stats"[^>]*>[\s\S]*?<\/p>/g;

const marksIn = (text: string) => text.match(HL_CHARS)?.join('') ?? '';

/**
 * Wraps highlighted text in {@link HL_OPEN}/{@link HL_CLOSE} so they survive
 * `proseOf`. Highlights are `==text==` and `<mark>` elements, except the
 * `debate-elided` marks (text recovered from the source, not highlighted) and
 * the marks in a card's `stats` line (a count, not text).
 */
function markHighlights(markdown: string): string {
  const open: boolean[] = [];
  return markdown
    .replace(HL_CHARS, '')
    .replace(STATS_PARAGRAPH, (block) => block.replace(MARK_TAG, ' '))
    .replace(MARK_TAG, (tag) => {
      if (tag.startsWith('</')) return open.pop() ? HL_CLOSE : ' ';
      const counted = !/\bdebate-elided\b/.test(tag);
      open.push(counted);
      return counted ? HL_OPEN : ' ';
    })
    .replace(MD_HIGHLIGHT, (match) => HL_OPEN + match.slice(2, -2) + HL_CLOSE);
}

/**
 * Strips Markdown/MDX syntax down to the words a reader sees. With `marked`,
 * the highlight markers from {@link markHighlights} are kept through the stripping.
 */
function proseOf(markdown: string, marked = false): string {
  const drop = marked ? (match: string) => ' ' + marksIn(match) : () => ' ';
  return markdown
    .replace(FENCE, ' ')
    .replace(/^---\n[\s\S]*?\n---\n/, drop) // frontmatter
    .replace(/^\s*(import|export)\s.*$/gm, drop)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, drop)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, (match, text: string) => text + (marked ? marksIn(match.slice(text.length + 1)) : ''))
    .replace(/<[^>]+>/g, drop)
    .replace(/\{[^{}]*\}/g, drop)
    .replace(/`([^`]*)`/g, '$1')
    .replace(/==|[*_#>|~]/g, ' ');
}

const WORD_OR_MARK = new RegExp(`[${HL_OPEN}${HL_CLOSE}]|${WORD.source}`, 'gu');

/**
 * Words inside highlighted text, split by the same rule as the Words count.
 * A marker depth rather than a per-mark tally means a word under several
 * overlapping or nested highlights still counts once.
 */
export function countHighlightedWords(markdown: string): number {
  const prose = proseOf(markHighlights(markdown.replace(FENCE, ' ')), true);
  let depth = 0;
  let count = 0;
  for (const [token] of prose.matchAll(WORD_OR_MARK)) {
    if (token === HL_OPEN) depth++;
    else if (token === HL_CLOSE) depth = Math.max(0, depth - 1);
    else if (depth > 0) count++;
  }
  return count;
}

/**
 * The page's running prose for the readability scores: no frontmatter, code,
 * headings, tables, links' URLs, citations or highlight marks. Each paragraph
 * ends up on its own line so a paragraph break also ends a sentence.
 */
export function readableProse(markdown: string): string {
  return markdown
    .replace(FENCE, '\n\n')
    .replace(/^---\n[\s\S]*?\n---\n/, '\n\n')
    .replace(/^\s*(import|export)\s.*$/gm, '')
    .replace(/^\s{0,3}#{1,6}\s.*$/gm, '\n')
    .replace(/^\s*\|.*$/gm, '')
    .replace(/^\s*[-*+]\s+|^\s*\d+[.)]\s+|^\s*>\s?/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\^[^\]]+\]:?/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^{}]*\}/g, ' ')
    .replace(AUTHOR_DATE, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/==|[*_~]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n');
}

const LIST_MARKER = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
const HTML_PARAGRAPH = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
const NOT_PROSE = /^(#|\||import\s|export\s|!\[|---)/;

/** Raw `<p>` elements in a unit of Markdown that hold words (an em-dash or a figure of stats alone is not one). */
function htmlParagraphs(unit: string): number {
  let count = 0;
  for (const match of unit.matchAll(HTML_PARAGRAPH)) if (/\p{L}/u.test(match[1]!.replace(/<[^>]+>/g, ''))) count++;
  return count;
}

/**
 * The paragraphs of a page's Markdown (code removed): each blank-line-separated
 * block of prose, and each item of a list, since list items often follow one
 * another with no blank line between them (a References list is one block of
 * hundreds of items). Raw HTML blocks, and list items written as HTML cards,
 * count the `<p>` elements in them that hold words, and a block that opens
 * with a tag and has no `<p>` (a component, a card grid) counts none. A list
 * item with words and no `<p>` counts as one.
 */
export function countParagraphs(markdown: string): number {
  let count = 0;
  const unit = (text: string, opensWithTag: boolean) => {
    if (!HAS_WORD.test(text.replace(/<[^>]+>/g, ' '))) return;
    if (/<p\b/i.test(text)) count += htmlParagraphs(text);
    else if (!opensWithTag) count += 1;
  };
  for (const raw of markdown.split(/\r?\n[ \t]*\r?\n/)) {
    const block = raw.trim();
    if (!block || NOT_PROSE.test(block)) continue;
    if (!LIST_MARKER.test(block)) {
      unit(block, /^<\/?[A-Za-z]/.test(block));
      continue;
    }
    let item: string[] = [];
    const flush = () => {
      if (item.length > 0) {
        const text = item.join('\n').replace(LIST_MARKER, '');
        unit(text, false);
      }
      item = [];
    };
    for (const line of block.split(/\r?\n/)) {
      if (LIST_MARKER.test(line)) flush();
      item.push(line);
    }
    flush();
  }
  return count;
}

const sentenceCache = new Map<string, number>();

/**
 * Sentences in a page's Markdown: its prose (no headings, tables, code or
 * `<summary>` lines), a line at a time, each run through the sentence
 * splitter. The count for a page is kept, as splitting a long page is slow
 * and its Markdown only changes with a deploy.
 */
export function sentenceCount(markdown: string): number {
  const cached = sentenceCache.get(markdown);
  if (cached !== undefined) return cached;
  const prose = readableProse(
    markdown
      .replace(/<summary\b[\s\S]*?<\/summary>/gi, '\n')
      .replace(/<\/(?:p|li|div|details|ul|ol|td|th|tr|blockquote|figcaption)>|<br\s*\/?>/gi, '\n'),
  );
  let count = 0;
  for (const line of prose.split('\n')) if (HAS_WORD.test(line)) count += countSentences(line);
  if (sentenceCache.size >= 50) sentenceCache.clear();
  sentenceCache.set(markdown, count);
  return count;
}

/**
 * Stats for one page.
 *
 * @param markdown - The page's processed Markdown (`page.data.getText('processed')`).
 * @param toc - The page's table of contents (each heading's `depth`).
 */
export function pageStats(markdown: string, toc: ReadonlyArray<{ depth: number }> = []): PageStats {
  const prose = proseOf(markdown);
  const words = prose.match(WORD)?.length ?? 0;
  const withoutCode = markdown.replace(FENCE, '');
  const paragraphs = countParagraphs(withoutCode);

  return {
    words,
    characters: prose.replace(/\s+/g, ' ').trim().length,
    readingMinutes: words === 0 ? 0 : Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
    paragraphs,
    sentences: sentenceCount(markdown),
    sections: toc.filter((item) => item.depth === 2).length,
    headings: toc.length,
    links: withoutCode.match(/(?<!!)\[[^\]]+\]\([^)]+\)/g)?.length ?? 0,
    images: (withoutCode.match(/!\[[^\]]*\]\([^)]+\)/g)?.length ?? 0) + (withoutCode.match(/<img\b/gi)?.length ?? 0),
    tables: withoutCode.match(/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/gm)?.length ?? 0,
    codeBlocks: markdown.match(FENCE)?.length ?? 0,
    citations:
      (withoutCode.match(AUTHOR_DATE)?.length ?? 0) + (withoutCode.match(/\[\^[^\]]+\](?!:)/g)?.length ?? 0),
    highlightedWords: countHighlightedWords(markdown),
    readability: readability(readableProse(markdown)),
  };
}
