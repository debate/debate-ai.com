/**
 * @fileoverview Request-time MDX compile for Synergy Slayer pages stored in
 * SQL, using `@fumadocs/mdx-remote` with the same remark/rehype plugins as
 * `source.config.ts`. MDX `import` lines are stripped (mdx-remote has no
 * bundler); Accordion and friends come from `getMDXComponents()`.
 *
 * @module lib/synergy-slayer/compile
 */
import { createCompiler } from '@fumadocs/mdx-remote';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import { remarkDebateHighlight } from '../mdx/remark-debate-highlight';
import { rehypeCitationCards } from '../mdx/rehype-citation-cards';
import { rehypeSentences } from '../mdx/rehype-sentences';
import { remarkDropTitleHeading } from '../mdx/remark-drop-title-heading';
import type { SynergySlayerMdxPage } from './access';
import { synergySlayerContentPath } from './sql-source';

/** Drop ESM imports mdx-remote cannot resolve; components are passed at render. */
export function stripMdxImports(source: string): string {
  return source.replace(/^[ \t]*import\s+[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*\r?\n/gm, '');
}

/** Build a content-relative path → source map for citation / backlink plugins. */
export function synergyPagesByPath(pages: readonly SynergySlayerMdxPage[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const page of pages) {
    map[synergySlayerContentPath(page.slug)] = page.content;
  }
  return map;
}

/**
 * Compile one Synergy Slayer page. Pass every page of the same paper in
 * `paperPages` so citation cards and backlinks can resolve without `node:fs`.
 */
export async function compileSynergySlayerMdx(options: {
  page: SynergySlayerMdxPage;
  paperPages: readonly SynergySlayerMdxPage[];
}) {
  const filePath = synergySlayerContentPath(options.page.slug);
  const pages = synergyPagesByPath(options.paperPages);
  const compiler = createCompiler({
    remarkImageOptions: false,
    remarkPlugins: [
      remarkDebateHighlight,
      remarkDropTitleHeading,
      [remarkMath, { singleDollarTextMath: false }],
    ],
    rehypePlugins: (defaults) => [
      rehypeKatex,
      ...defaults,
      [rehypeCitationCards, { pages }],
      rehypeSentences,
    ],
  });

  return compiler.compile({
    source: stripMdxImports(options.page.content),
    filePath,
  });
}

/** Plain text for Ask AI / metrics: strip frontmatter and import lines. */
export function synergySlayerPlainMarkdown(content: string): string {
  const withoutImports = stripMdxImports(content);
  const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(withoutImports);
  return (match ? withoutImports.slice(match[0].length) : withoutImports).trim();
}
