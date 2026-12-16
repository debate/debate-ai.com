/**
 * @file collect-authors.ts
 * @description Reads the docs folders that have a `references.mdx` from disk
 * and builds the authors dataset from them. Node only (it uses `node:fs`);
 * `extract-authors.ts` holds the parsing, which needs no file system.
 *
 * A folder's pages are listed in the order its `meta.json` gives, so the
 * "cited in" links of a card read in the order of the paper.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectionPath, extractAuthorsDataset, type CollectionSource } from './extract-authors';
import type { AuthorsDataset } from './types';

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONTENT_ROOT = join(PACKAGE_ROOT, 'content');

/** A content folder to read, and the path its folders are filed under (`dir`) in the dataset. */
export interface ContentRoot {
  root: string;
  prefix: string;
}

/**
 * Docs MDX for author extraction. Synergy papers live under `journal-mdx/`
 * (SQL source of truth); other docs stay under `content/docs/` (whose
 * `journal/{paper}` stubs are skipped — see {@link SYNERGY_PAPER_SLUGS}).
 */
const CONTENT_ROOTS: ContentRoot[] = [
  { root: join(CONTENT_ROOT, 'docs'), prefix: '' },
  { root: join(PACKAGE_ROOT, 'journal-mdx'), prefix: 'journal' },
];
const REFERENCES_FILE = 'references.mdx';

/** Paper folders whose full MDX is under `journal-mdx/`, not `content/docs`. */
const SYNERGY_PAPER_SLUGS = new Set([
  'critiques',
  'critical-theory',
  'intrinsicness',
  'activism',
  'collective-consciousness',
]);

function frontmatterTitle(source: string, fallback: string): string {
  const raw = /^---\r?\n[\s\S]*?\btitle:\s*(.+?)\s*\r?\n[\s\S]*?---/.exec(source)?.[1] ?? '';
  const title = raw.replace(/^(["'])(.*)\1$/, '$2').trim();
  return title || fallback;
}

function findReferenceFolders(root: string): string[] {
  const found: string[] = [];
  const skipSynergyStubs = root === join(CONTENT_ROOT, 'docs');
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (!statSync(path).isDirectory()) continue;
      // content/docs/journal/{paper} stubs — full bodies are in journal-mdx/.
      if (skipSynergyStubs && SYNERGY_PAPER_SLUGS.has(name) && dir.endsWith(`${join('journal')}`)) {
        continue;
      }
      if (existsSync(join(path, REFERENCES_FILE))) found.push(path);
      walk(path);
    }
  };
  walk(root);
  return found;
}

function pageOrder(folder: string): string[] {
  const names = new Set(
    readdirSync(folder)
      .filter((file) => /\.mdx?$/.test(file))
      .map((file) => file.replace(/\.mdx?$/, '')),
  );
  let listed: string[] = [];
  try {
    const meta = JSON.parse(readFileSync(join(folder, 'meta.json'), 'utf8')) as { pages?: string[] };
    listed = (meta.pages ?? []).filter((page) => names.has(page));
  } catch {
    listed = [];
  }
  const rest = [...names].filter((name) => !listed.includes(name)).sort();
  return [...listed, ...rest].filter((name) => name !== 'references');
}

/** The URL path of a docs page: `index` stands for its folder. */
function pagePath(dir: string, name: string): string {
  return name === 'index' ? collectionPath(dir) : `${collectionPath(dir)}/${name}`;
}

/** Every folder with a References page, read from `content/docs` (including `journal/`). */
export function collectCollections(roots: ContentRoot[] = CONTENT_ROOTS): CollectionSource[] {
  return roots.flatMap(({ root, prefix }) => collectionsIn(root, prefix));
}

function collectionsIn(root: string, prefix: string): CollectionSource[] {
  return findReferenceFolders(root).map((folder) => {
    const relativeDir = relative(root, folder).split('\\').join('/');
    const dir = prefix ? `${prefix}/${relativeDir}` : relativeDir;
    const source = (name: string) => {
      const file = ['.mdx', '.md'].map((ext) => join(folder, `${name}${ext}`)).find((candidate) => existsSync(candidate));
      return file ? readFileSync(file, 'utf8') : '';
    };
    const indexSource = source('index');
    const pages = pageOrder(folder).map((name) => {
      const text = source(name);
      return { path: pagePath(dir, name), title: frontmatterTitle(text, name), source: text };
    });
    return {
      dir,
      title: frontmatterTitle(indexSource, dir),
      referencesSource: readFileSync(join(folder, REFERENCES_FILE), 'utf8'),
      pages,
    };
  });
}

/** The authors dataset of the docs on disk. */
export function buildAuthorsDataset(roots: ContentRoot[] = CONTENT_ROOTS): AuthorsDataset {
  return extractAuthorsDataset(collectCollections(roots));
}
