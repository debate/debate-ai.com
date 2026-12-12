/**
 * @fileoverview Compile Shared Cites card Markdown with the same fumadocs
 * `@fumadocs/mdx-remote` pipeline Synergy Slayer uses, but as **Markdown**
 * (`format: "md"`) because card HTML → Markdown is untrusted caselist /
 * corpus input and must not run as MDX JavaScript.
 *
 * Highlights (`==text==` from `<mark>`) keep working by compiling under a
 * Synergy Slayer content path so {@link remarkDebateHighlight} applies.
 *
 * @module lib/shared-cites/compile
 */
import { createCompiler } from "@fumadocs/mdx-remote"
import rehypeKatex from "rehype-katex"
import remarkMath from "remark-math"
import { remarkDebateHighlight } from "../mdx/remark-debate-highlight"
import { rehypeSentences } from "../mdx/rehype-sentences"

/**
 * Fake Synergy content path so `==…==` becomes `<mark class="debate-hl">`
 * the same way journal papers do. Not a real file on disk.
 */
export const SHARED_CITE_MD_PATH = "journal/critiques/shared-cite.md"

/** Cap request bodies so a huge paste cannot freeze the Worker compile. */
export const SHARED_CITE_MARKDOWN_MAX_CHARS = 200_000

/**
 * Compiles card Markdown to the JavaScript string {@link executeMdxSync}
 * (from `@fumadocs/mdx-remote/client`) expects, plus the fumadocs TOC.
 */
export async function compileSharedCiteMarkdown(source: string): Promise<{
  compiled: string
}> {
  const compiler = createCompiler({
    format: "md",
    remarkImageOptions: false,
    remarkPlugins: [
      remarkDebateHighlight,
      [remarkMath, { singleDollarTextMath: false }],
    ],
    rehypePlugins: (defaults) => [rehypeKatex, ...defaults, rehypeSentences],
  })

  const file = await compiler.compileFile({
    value: source,
    path: SHARED_CITE_MD_PATH,
  })
  return { compiled: String(file) }
}
