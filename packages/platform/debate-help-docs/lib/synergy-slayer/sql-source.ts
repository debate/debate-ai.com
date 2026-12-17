/**
 * @fileoverview Fumadocs `loader()` source built from Synergy Slayer SQL rows
 * (`slug`, `title`, `description`, `content`), matching the MDX Remote custom
 * source pattern.
 *
 * @module lib/synergy-slayer/sql-source
 */
import type { SynergySlayerMdxPage } from './access';

/** Virtual page file for `loader({ source: { files } })`. */
export type SynergySlayerVirtualPage = {
  type: 'page';
  path: string;
  data: {
    title: string;
    description: string;
    /** Raw MDX; compile with {@link compileSynergySlayerMdx}. */
    content: string;
  };
};

/**
 * Map SQL rows to Fumadocs virtual files under `journal/`.
 *
 * @example
 * ```ts
 * import { loader } from 'fumadocs-core/source';
 * import { createSynergySlayerSource } from './sql-source';
 *
 * const source = loader({
 *   baseUrl: '/docs',
 *   source: createSynergySlayerSource(await rows),
 * });
 * ```
 */
export function createSynergySlayerSource(rows: readonly SynergySlayerMdxPage[]): {
  files: SynergySlayerVirtualPage[];
} {
  return {
    files: rows.map((row) => ({
      type: 'page' as const,
      path: `journal/${row.slug.replace(/\.mdx?$/i, '')}.mdx`,
      data: {
        title: row.title,
        description: row.description,
        content: row.content,
      },
    })),
  };
}

/** Content-relative path of a docs-source page, e.g. `journal/critiques/index.mdx`. */
export function synergySlayerContentPath(slug: string): string {
  const clean = slug.replace(/^journal\//, '').replace(/\.mdx?$/i, '');
  return `journal/${clean}.mdx`;
}

/** Slug under `journal/` for a docs page path or URL slug list. */
export function synergySlayerSlugFromPath(path: string): string | null {
  const normalized = path.replace(/\\/g, '/').replace(/^\//, '');
  const match = /(?:^|\/)journal\/(.+?)(?:\.mdx?)?$/.exec(normalized);
  return match?.[1] ?? null;
}

/** Whether a docs-source slug (with leading `journal`) is a Synergy paper page. */
export function isSynergySlayerSqlSlug(slugs: string[] | undefined): boolean {
  if (!slugs || slugs[0] !== 'journal' || slugs.length < 2) return false;
  const paper = slugs[1];
  return (
    paper === 'critiques' ||
    paper === 'critical-theory' ||
    paper === 'intrinsicness' ||
    paper === 'activism' ||
    paper === 'collective-consciousness'
  );
}

/**
 * SQL row slug candidates for a docs-source slug under `journal/`.
 * Fumadocs maps `/journal/critiques` → `critiques/index.mdx`, while SQL rows
 * store `critiques/index` — so a bare paper folder also tries `/index`.
 */
export function synergySlayerSqlLookupSlugs(docsSlug: string[] | undefined): string[] {
  if (!isSynergySlayerSqlSlug(docsSlug)) return [];
  const paperSlug = docsSlug!.slice(1).join('/');
  if (!paperSlug) return [];
  if (paperSlug.includes('/')) return [paperSlug];
  return [paperSlug, `${paperSlug}/index`];
}
