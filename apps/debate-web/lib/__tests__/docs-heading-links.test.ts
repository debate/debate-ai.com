/**
 * @fileoverview Headings must not contain markdown links.
 *
 * Fumadocs maps `h1`–`h6` to `Heading`, which wraps children in a permalink
 * `<a href="#…">`. A markdown link inside that heading becomes a nested
 * `<a>`, which HTML5 reparses by closing the outer link early. React then
 * hydrates against a different DOM and throws Minified React error #418
 * (`args[]=HTML`) — the failure that hit `/docs/features` and
 * `/docs/debate-basics/debate-theory-papers`.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const CONTENT = join(REPO_ROOT, "packages/platform/debate-help-docs/content")

const mdxFiles = readdirSync(CONTENT, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.mdx?$/.test(file))
  .map((file) => join(CONTENT, file))

/** Markdown with fenced code removed so link patterns inside fences are ignored. */
const withoutFencedCode = (mdx: string) => mdx.replace(/```[\s\S]*?```/g, "")

/**
 * Heading lines (`#` … `######`) whose text still contains a markdown link
 * `[label](url)`. ATX heading IDs (`[#slug]`) at the end are not links.
 */
function headingsWithMarkdownLinks(mdx: string): string[] {
  const hits: string[] = []
  for (const line of withoutFencedCode(mdx).split("\n")) {
    if (!/^#{1,6}\s/.test(line)) continue
    // Drop a trailing fumadocs/explicit heading id so `[#slug]` is not a hit.
    const withoutId = line.replace(/\s\[#[^\]]+\]\s*$/, "")
    if (/\[[^\]]+\]\([^)]+\)/.test(withoutId)) hits.push(line.trim())
  }
  return hits
}

describe("help-docs headings", () => {
  it.each(mdxFiles.map((file) => [relative(CONTENT, file), file]))(
    "%s has no markdown links inside headings",
    (_name, file) => {
      expect(headingsWithMarkdownLinks(readFileSync(file, "utf8"))).toEqual([])
    },
  )
})
