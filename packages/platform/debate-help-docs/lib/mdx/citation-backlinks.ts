/**
 * @file citation-backlinks.ts
 * @description Finds, for each entry of a References page, every place the
 * papers of its folder cite it, so the page can link back to them.
 *
 * Nothing is listed by hand. Each page of the folder is compiled with the
 * same remark plugins the site uses and the same `linkCitations` walk that
 * turns its citations into `<CitationCard>` links, and the anchor ids that
 * walk gives each citation (`citation-links.ts`) are collected. The result
 * is, per entry, the pages that cite it with the id of each citation, so a
 * back-link scrolls to the exact words. A new paper needs no change here:
 * any `.md` / `.mdx` file next to a References page is scanned. An entry
 * nobody cites has no back-links.
 *
 * Page order follows the folder's `meta.json`; pages it does not list come
 * after, by file name.
 */
import { createProcessor } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { CitationIndex } from './citation-cards';
import { collectCitations, linkCitations, type HastNode } from './citation-links';
import { remarkDebateHighlight } from './remark-debate-highlight';

/** The pages of one paper that cite an entry. */
export interface PageBacklinks {
  /** The page's URL path, without a hash. */
  url: string;
  /** Short name for the link: `§3` for a page titled `3. …`, else the title. */
  label: string;
  /** The page's full title. */
  title: string;
  /** Anchor ids of the citations on that page, in reading order. */
  anchors: string[];
}

/** Entry anchor id (`ref-shanahan-1993`) → the pages citing it. Uncited entries are absent. */
export type BacklinkMap = Map<string, PageBacklinks[]>;

const PAGE_FILE = /\.mdx?$/;
const MAX_LABEL = 48;

/** The `title:` of a page's frontmatter, and the source without the frontmatter. */
export function splitFrontmatter(source: string): { title?: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!match) return { body: source };
  const raw = /^title:[ \t]*(.+?)[ \t]*$/m.exec(match[1]!)?.[1];
  let title = raw;
  if (raw && /^(["']).*\1$/.test(raw)) {
    try {
      title = raw.startsWith('"') ? (JSON.parse(raw) as string) : raw.slice(1, -1).replace(/''/g, "'");
    } catch {
      title = raw.slice(1, -1);
    }
  }
  return { title, body: source.slice(match[0].length) };
}

/** `3. The Nirvana Fallacy` → `§3`; any other title, shortened. */
export function backlinkLabel(title: string): string {
  const number = /^(\d+)\.\s/.exec(title)?.[1];
  if (number) return `§${number}`;
  return title.length > MAX_LABEL ? `${title.slice(0, MAX_LABEL - 1).trimEnd()}…` : title;
}

function walkFiles(dir: string, base = ''): string[] {
  const out: string[] = [];
  for (const dirent of readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${dirent.name}` : dirent.name;
    if (dirent.isDirectory()) out.push(...walkFiles(dir, rel));
    else if (PAGE_FILE.test(dirent.name)) out.push(rel);
  }
  return out;
}

/** Page slugs in `meta.json` order (`---Part I---` separators skipped), else empty. */
function metaOrder(dir: string): string[] {
  try {
    const meta = JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8')) as { pages?: unknown };
    return (Array.isArray(meta.pages) ? meta.pages : []).filter(
      (page): page is string => typeof page === 'string' && !/^(---|\.\.\.)/.test(page),
    );
  } catch {
    return [];
  }
}

const slugOf = (file: string) => file.replace(PAGE_FILE, '');

/** The folder's page files, in navigation order. */
export function orderedPageFiles(dir: string, skip: string): string[] {
  const files = walkFiles(dir)
    .filter((file) => file !== skip)
    .sort();
  const order = metaOrder(dir);
  const rank = (file: string) => {
    const at = order.indexOf(slugOf(file));
    return at < 0 ? order.length : at;
  };
  return files.map((file, i) => ({ file, i })).sort((a, b) => rank(a.file) - rank(b.file) || a.i - b.i).map(({ file }) => file);
}

/**
 * The page's tree after the site's remark plugins and the citation walk. The
 * file path matters: `remarkDebateHighlight` keeps `==highlights==` (which
 * split text nodes, and so citations) only for pages under a paper's folder.
 */
function linkedTree(file: string, body: string, index: CitationIndex, referencesUrl: string): HastNode {
  let tree: HastNode | undefined;
  const capture = () => (root: HastNode) => {
    linkCitations(root, index, referencesUrl);
    tree = root;
  };
  createProcessor({
    format: 'mdx',
    remarkPlugins: [remarkGfm, [remarkMath, { singleDollarTextMath: false }], remarkDebateHighlight],
    rehypePlugins: [capture],
  }).processSync({ path: file, value: body });
  return tree ?? { type: 'root', children: [] };
}

/**
 * Backlinks from an in-memory map of content-relative paths → MDX source
 * (SQL-backed / `@fumadocs/mdx-remote` compile). Keys look like
 * `journal/critiques/01-….mdx`.
 */
export function buildBacklinksFromPages(
  collectionDir: string,
  referencesFile: string,
  pagesUrl: string,
  index: CitationIndex,
  referencesUrl: string,
  pages: Record<string, string>,
): BacklinkMap {
  const prefix = collectionDir.replace(/\/?$/, '/');
  const skip = `${prefix}${referencesFile}`;
  const files = Object.keys(pages)
    .filter((key) => {
      const normalized = key.replace(/\\/g, '/');
      return normalized.startsWith(prefix) && normalized !== skip && PAGE_FILE.test(normalized);
    })
    .map((key) => key.slice(prefix.length))
    .sort();
  const order = (() => {
    const metaKey = Object.keys(pages).find((key) => key.replace(/\\/g, '/') === `${prefix}meta.json`);
    if (!metaKey) return [] as string[];
    try {
      const meta = JSON.parse(pages[metaKey]!) as { pages?: unknown };
      return (Array.isArray(meta.pages) ? meta.pages : []).filter(
        (page): page is string => typeof page === 'string' && !/^(---|\.\.\.)/.test(page),
      );
    } catch {
      return [];
    }
  })();
  const rank = (file: string) => {
    const at = order.indexOf(slugOf(file));
    return at < 0 ? order.length : at;
  };
  const ordered = files
    .map((file, i) => ({ file, i }))
    .sort((a, b) => rank(a.file) - rank(b.file) || a.i - b.i)
    .map(({ file }) => file);

  const backlinks: BacklinkMap = new Map();
  for (const file of ordered) {
    const source = pages[`${prefix}${file}`] ?? pages[`${collectionDir.replace(/\/$/, '')}/${file}`];
    if (!source) continue;
    const { title, body } = splitFrontmatter(source);
    const virtualPath = `${prefix}${file}`;
    const found = collectCitations(linkedTree(virtualPath, body, index, referencesUrl));
    if (found.length === 0) continue;
    const slug = slugOf(file).replace(/(^|\/)index$/, '');
    const url = `${pagesUrl}${slug ? `/${slug}` : ''}`;
    const pageTitle = title ?? (path.basename(slugOf(file)) || 'Page');
    const byEntry = new Map<string, string[]>();
    for (const { entryId, anchor } of found) byEntry.set(entryId, [...(byEntry.get(entryId) ?? []), anchor]);
    for (const [entryId, anchors] of byEntry) {
      const list = backlinks.get(entryId) ?? [];
      list.push({ url, label: backlinkLabel(pageTitle), title: pageTitle, anchors });
      backlinks.set(entryId, list);
    }
  }
  return backlinks;
}

/**
 * The pages of `dir` that cite each entry of `index`.
 *
 * @param dir - Absolute folder holding the papers' pages and its References page.
 * @param referencesFile - The References page's file name inside `dir`.
 * @param pagesUrl - The folder's URL path, e.g. `/journal/critiques`.
 * @param index - The References page's citation index.
 * @param referencesUrl - The References page's URL path (what the citation links point at).
 * @param pages - Optional content-relative path → source map; when set, disk is not read.
 */
export function buildBacklinks(
  dir: string,
  referencesFile: string,
  pagesUrl: string,
  index: CitationIndex,
  referencesUrl: string,
  pages?: Record<string, string>,
): BacklinkMap {
  if (pages) {
    const normalized = dir.replace(/\\/g, '/');
    const at = normalized.indexOf('/journal/');
    const collectionDir = at >= 0 ? normalized.slice(at + 1).replace(/\/?$/, '/') : `${normalized.replace(/\/?$/, '/')}`;
    return buildBacklinksFromPages(collectionDir, referencesFile, pagesUrl, index, referencesUrl, pages);
  }
  const backlinks: BacklinkMap = new Map();
  for (const file of orderedPageFiles(dir, referencesFile)) {
    const { title, body } = splitFrontmatter(readFileSync(path.join(dir, file), 'utf8'));
    const found = collectCitations(linkedTree(path.resolve(dir, file), body, index, referencesUrl));
    if (found.length === 0) continue;
    const slug = slugOf(file).replace(/(^|\/)index$/, '');
    const url = `${pagesUrl}${slug ? `/${slug}` : ''}`;
    const pageTitle = title ?? (path.basename(slugOf(file)) || 'Page');
    const byEntry = new Map<string, string[]>();
    for (const { entryId, anchor } of found) byEntry.set(entryId, [...(byEntry.get(entryId) ?? []), anchor]);
    for (const [entryId, anchors] of byEntry) {
      const list = backlinks.get(entryId) ?? [];
      list.push({ url, label: backlinkLabel(pageTitle), title: pageTitle, anchors });
      backlinks.set(entryId, list);
    }
  }
  return backlinks;
}
