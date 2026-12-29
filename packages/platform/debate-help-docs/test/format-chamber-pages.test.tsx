/** @vitest-environment jsdom */
/**
 * @fileoverview Every docs page with a chamber diagram server-renders HTML the
 * browser keeps as written. MDX wraps text on its own line in a paragraph, so a
 * multi-line `<p>` in a page becomes a `<p>` inside a `<p>`; the browser splits
 * it, and React then fails to hydrate the page.
 */
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { evaluate } from "@mdx-js/mdx"
import * as runtime from "react/jsx-runtime"
import { renderToString } from "react-dom/server"
import remarkGfm from "remark-gfm"
import { describe, expect, it } from "vite-plus/test"

import { getMDXComponents } from "../mdx-components"

const CONTENT = join(import.meta.dirname, "../content/docs")

const pages = readdirSync(CONTENT, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".mdx"))
  .map((file) => ({ file, source: readFileSync(join(CONTENT, file), "utf8") }))
  .filter(({ source }) => source.includes("<FormatChamberDiagram"))

async function renderPage(source: string): Promise<string> {
  // The pages only import components that `getMDXComponents` also supplies.
  const body = source.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/^import .*$/gm, "")
  const { default: Page } = await evaluate(body, {
    ...runtime,
    remarkPlugins: [remarkGfm],
  })
  return renderToString(<Page components={getMDXComponents()} />)
}

/** Each element as `parent > child`, in document order, as the server wrote them. */
function writtenElements(html: string): string[] {
  const VOID = new Set(["area", "base", "br", "col", "hr", "img", "input", "link", "meta", "source", "wbr"])
  const open: string[] = []
  const found: string[] = []
  for (const [, close, name, selfClose] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)(?:"[^"]*"|[^">])*?(\/?)>/g)) {
    if (close) {
      open.pop()
      continue
    }
    found.push(`${open.at(-1) ?? "root"} > ${name}`)
    if (!selfClose && !VOID.has(name!)) open.push(name!)
  }
  return found
}

/** The same list, as the browser's parser builds them. */
function parsedElements(html: string): string[] {
  const root = document.createElement("div")
  root.innerHTML = html
  return [...root.querySelectorAll("*")].map(
    (element) => `${element.parentElement === root ? "root" : element.parentElement!.tagName.toLowerCase()} > ${element.tagName.toLowerCase()}`,
  )
}

describe("pages with a chamber diagram", () => {
  it("covers the formats page and the World Schools guide", () => {
    expect(pages.map(({ file }) => file)).toEqual(
      expect.arrayContaining(["debate-basics/formats-rules.mdx", "debate-basics/world-schools.mdx"]),
    )
  })

  it.each(pages)("$file renders HTML the browser does not rearrange", async ({ source }) => {
    const html = await renderPage(source)
    expect(html).toContain("data-format-chamber")
    expect(parsedElements(html)).toEqual(writtenElements(html).map((entry) => entry.toLowerCase()))
  }, 30_000)

  it("notices a multi-line paragraph tag", async () => {
    const html = await renderPage("<p>\n  Text on its own line.\n</p>\n")
    expect(parsedElements(html)).not.toEqual(writtenElements(html))
  })
})
