/**
 * @file paper-counts.ts
 * @description The word and reference counts shown as badges on each Volume 1
 * paper card of the About Journal page (`content/journal/index.mdx`), worked
 * out from the paper's source MDX so the badges can be checked against it.
 *
 * Words: every page of the paper's folder except its References page, counted
 * with `pageStats` (the same count as the page Info button), which leaves out
 * frontmatter, code blocks, imports, tags and components, link URLs and
 * Markdown punctuation. References: the top-level numbered items in the
 * paper's `references.mdx`, or 0 when the paper has no references list.
 * Node-only: it reads the content folder.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageStats } from '../fumadocs/page-stats';

export const JOURNAL_CONTENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'journal');

const REFERENCES_FILE = 'references.mdx';
const REFERENCE_ITEM = /^\d+\. /gm;

export interface PaperCounts {
  words: number;
  references: number;
}

/** The count badges for the paper in `content/journal/<slug>/`. */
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
