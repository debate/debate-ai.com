/**
 * @fileoverview Request-time MDX compile for Synergy Slayer pages stored in
 * SQL, using `@fumadocs/mdx-remote` with the same remark/rehype plugins as
 * `source.config.ts`. MDX `import` lines are stripped (mdx-remote has no
 * bundler); Accordion and friends come from `getMDXComponents()`.
 *
 * Cloudflare Workers forbid `new Function` / `AsyncFunction` ("Code generation
 * from strings disallowed"), so journal routes never call
 * {@link compileSynergySlayerMdx} (full compile + execute) on the Worker.
 * They use {@link compileSynergySlayerMdxFile} instead — `compileFile` only —
 * and {@link executeMdxSync} in the browser (same pattern as Shared Cites).
 * Full Synergy MDX lives in `journal-mdx/` + D1, not in the Vite/RSC graph.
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

/**
 * Whether this runtime can evaluate `@fumadocs/mdx-remote` output.
 * Probes the same `AsyncFunction` constructor mdx-remote uses. False on
 * Cloudflare Workers (and any isolate with eval disabled).
 */
export function mdxRemoteRuntimeEvalSupported(): boolean {
  try {
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
      ...args: string[]
    ) => (...args: unknown[]) => Promise<unknown>;
    // Same shape as `@fumadocs/mdx-remote`'s `executeMdx` (new AsyncFunction(...keys, compiled)).
    void new AsyncFunction('return 1')();
    return true;
  } catch {
    return false;
  }
}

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

function synergyCompiler(pages: Record<string, string>) {
  return createCompiler({
    remarkImageOptions: false,
    // Synergy papers are prose; skipping rehype-code keeps Shiki's ~7 MiB of
    // language grammars out of the Worker (see vite serverDropsShikiLangChunks).
    rehypeCodeOptions: false,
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
}

/**
 * Compile one Synergy Slayer page to a React body. Needs `AsyncFunction`
 * (not available on Workers). Prefer {@link compileSynergySlayerMdxFile} +
 * client `executeMdxSync` in production.
 */
export async function compileSynergySlayerMdx(options: {
  page: SynergySlayerMdxPage;
  paperPages: readonly SynergySlayerMdxPage[];
}) {
  if (!mdxRemoteRuntimeEvalSupported()) {
    throw new EvalError(
      'Code generation from strings disallowed for this context: Synergy MDX remote compile needs AsyncFunction',
    );
  }
  const filePath = synergySlayerContentPath(options.page.slug);
  const pages = synergyPagesByPath(options.paperPages);
  return synergyCompiler(pages).compile({
    source: stripMdxImports(options.page.content),
    filePath,
  });
}

/**
 * Compile Synergy MDX to the JavaScript string `@fumadocs/mdx-remote/client`'s
 * `executeMdxSync` expects. Safe on Cloudflare Workers (no `AsyncFunction`).
 */
export async function compileSynergySlayerMdxFile(options: {
  page: SynergySlayerMdxPage;
  paperPages: readonly SynergySlayerMdxPage[];
}): Promise<{ compiled: string }> {
  const filePath = synergySlayerContentPath(options.page.slug);
  const pages = synergyPagesByPath(options.paperPages);
  const file = await synergyCompiler(pages).compileFile({
    value: stripMdxImports(options.page.content),
    path: filePath,
  });
  return { compiled: String(file) };
}

/** Plain text for Ask AI / metrics: strip frontmatter and import lines. */
export function synergySlayerPlainMarkdown(content: string): string {
  const withoutImports = stripMdxImports(content);
  const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(withoutImports);
  return (match ? withoutImports.slice(match[0].length) : withoutImports).trim();
}
