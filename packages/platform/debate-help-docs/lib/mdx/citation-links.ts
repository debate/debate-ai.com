/**
 * @file citation-links.ts
 * @description Turns the author-date citations in a page's tree into
 * `<CitationCard>` links, and gives each one a stable anchor id.
 *
 * The anchor id is `cite-<entry>-<n>`: the References entry's id without its
 * `ref-` prefix, then the citation's 1-based position among that entry's
 * citations on the page, in document order (`cite-shanahan-1993-2` is the
 * second place a page cites Shanahan 1993). The id depends only on the
 * page's text and the References list, so it is the same on every build and
 * the References page can link to it (`citation-backlinks.ts` walks each
 * page with this same function and lists the ids it finds).
 *
 * Pure tree work, no file system, so it runs in the MDX build and in tests.
 */
import {
  citeAuthors,
  findCitations,
  spokenCite,
  type CitationIndex,
  type ReferenceEntry,
} from './citation-cards';

/** The MDX component each matched citation renders as. */
export const CITATION_COMPONENT = 'CitationCard';

/** The minimal hast / MDX-JSX shape these plugins touch. */
export interface HastNode {
  type: string;
  tagName?: string;
  name?: string | null;
  value?: string;
  properties?: Record<string, unknown>;
  attributes?: { type: string; name: string; value: string }[];
  children?: HastNode[];
}

const SKIP_TAGS = new Set(['a', 'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'script', 'style']);

/** How many times each entry has been cited so far on one page. */
export type CitationCounts = Map<string, number>;

/** `ref-shanahan-1993` + 2 → `cite-shanahan-1993-2`. */
export function citationAnchorId(entryId: string, occurrence: number): string {
  return `cite-${entryId.replace(/^ref-/, '')}-${occurrence}`;
}

/** The `<CitationCard>` element for one matched citation. */
function citationElement(entry: ReferenceEntry, label: string, href: string, anchor: string): HastNode {
  const attribute = (name: string, value: string) => ({ type: 'mdxJsxAttribute', name, value });
  return {
    type: 'mdxJsxTextElement',
    name: CITATION_COMPONENT,
    attributes: [
      attribute('id', anchor),
      attribute('href', `${href}#${entry.id}`),
      attribute('number', String(entry.number)),
      attribute('citation', entry.citationHtml),
      attribute('card', entry.cardHtml),
      attribute('spoken', spokenCite(entry)),
      attribute('authors', citeAuthors(entry)),
      attribute('year', entry.year),
    ],
    children: [{ type: 'text', value: label }],
  };
}

/** Splits one text node around its citations. */
function linkText(
  node: HastNode,
  index: CitationIndex,
  href: string,
  counts: CitationCounts,
): HastNode[] | undefined {
  const text = node.value ?? '';
  const matches = findCitations(text, index);
  if (matches.length === 0) return undefined;
  const out: HastNode[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start < cursor) continue;
    if (match.start > cursor) out.push({ type: 'text', value: text.slice(cursor, match.start) });
    const occurrence = (counts.get(match.entry.id) ?? 0) + 1;
    counts.set(match.entry.id, occurrence);
    out.push(
      citationElement(
        match.entry,
        text.slice(match.start, match.end),
        href,
        citationAnchorId(match.entry.id, occurrence),
      ),
    );
    cursor = match.end;
  }
  if (cursor < text.length) out.push({ type: 'text', value: text.slice(cursor) });
  return out;
}

/**
 * Replaces each citation under `node` with a `<CitationCard>`, in document
 * order. Text inside links, code and headings is left alone.
 */
export function linkCitations(
  node: HastNode,
  index: CitationIndex,
  href: string,
  counts: CitationCounts = new Map(),
): void {
  if (!node.children) return;
  if (node.type === 'element' && SKIP_TAGS.has(node.tagName ?? '')) return;
  if (node.name === CITATION_COMPONENT) return;
  const next: HastNode[] = [];
  for (const child of node.children) {
    const replaced = child.type === 'text' ? linkText(child, index, href, counts) : undefined;
    if (replaced) next.push(...replaced);
    else {
      linkCitations(child, index, href, counts);
      next.push(child);
    }
  }
  node.children = next;
}

/** One `<CitationCard>` found in a linked tree. */
export interface FoundCitation {
  /** The References entry's anchor id, `ref-shanahan-1993`. */
  entryId: string;
  /** The inline citation's own anchor id, `cite-shanahan-1993-2`. */
  anchor: string;
}

/** Every `<CitationCard>` under a tree `linkCitations` has run on, in document order. */
export function collectCitations(node: HastNode, found: FoundCitation[] = []): FoundCitation[] {
  if (node.name === CITATION_COMPONENT) {
    const attr = (name: string) => node.attributes?.find((a) => a.name === name)?.value;
    const anchor = attr('id');
    const entryId = attr('href')?.split('#')[1];
    if (anchor && entryId) found.push({ entryId, anchor });
    return found;
  }
  for (const child of node.children ?? []) collectCitations(child, found);
  return found;
}
